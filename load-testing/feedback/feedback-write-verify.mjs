import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { Feedback } from '../../backend/src/models/feedback.model.js'
import { Hotel } from '../../backend/src/models/hotel.model.js'

const backendRequire = createRequire(new URL('../../backend/package.json', import.meta.url))
const mongoose = backendRequire('mongoose')

const RUN_ID = String(process.env.RUN_ID || '').trim()
const HOTEL_ID = String(process.env.FEEDBACK_TEST_HOTEL_ID || '').trim()
const RESULT_ARGUMENT = process.argv[2]
const RUN_CONTACT_PREFIX = `k6-feedback-load-${RUN_ID}-`
const EXPECTED_DATABASE_NAME = 'hotel_feedback_loadtest'
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1'])

function normalizeHost(host) {
  const normalized = String(host || '').toLowerCase()
  return normalized.startsWith('[') && normalized.endsWith(']')
    ? normalized.slice(1, -1)
    : normalized
}

function assertConfiguration() {
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(RUN_ID)) {
    throw new Error('RUN_ID is required and must match the identifier used for the k6 run')
  }
  if (!/^[a-f\d]{24}$/i.test(HOTEL_ID)) {
    throw new Error('FEEDBACK_TEST_HOTEL_ID must be the dedicated test hotel ObjectId')
  }
  if (!RESULT_ARGUMENT) {
    throw new Error('Pass the timestamped k6 JSON summary file path as the first argument')
  }
}

function calculateAverageRating(feedbacks, fieldName) {
  if (feedbacks.length === 0) return 0
  const sum = feedbacks.reduce((acc, feedback) => acc + feedback.ratings[fieldName], 0)
  // Match feedback.controller.js: parseFloat((sum / count).toFixed(2)).
  return parseFloat((sum / feedbacks.length).toFixed(2))
}

function metricCount(summary, name) {
  const count = summary?.metrics?.[name]?.values?.count
  if (!Number.isSafeInteger(count) || count < 0) {
    throw new Error(`The k6 summary is missing a valid ${name} count`)
  }
  return count
}

function optionalMetricCount(summary, name) {
  if (!Object.hasOwn(summary?.metrics || {}, name)) return 0
  return metricCount(summary, name)
}

function metricRate(summary, name) {
  const rate = summary?.metrics?.[name]?.values?.rate
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new Error(`The k6 summary is missing a valid ${name} rate`)
  }
  return rate
}

async function connectReadOnlyApiTestDatabase() {
  if (String(process.env.TEST_ENV || '').toLowerCase() !== 'local'
    || process.env.APP_DATABASE_ENV !== 'test'
    || String(process.env.NODE_ENV || '').toLowerCase() === 'production') {
    throw new Error('Read-only feedback verification requires TEST_ENV=local, APP_DATABASE_ENV=test and nonproduction NODE_ENV')
  }
  if (process.env.API_TEST_DATABASE_NAME !== EXPECTED_DATABASE_NAME) {
    throw new Error(`API_TEST_DATABASE_NAME must exactly equal ${EXPECTED_DATABASE_NAME}`)
  }

  const expectedHost = normalizeHost(process.env.API_TEST_DATABASE_HOST)
  if (!LOOPBACK_HOSTS.has(expectedHost)) {
    throw new Error('API_TEST_DATABASE_HOST must be a loopback host for local verification')
  }

  let mongoUrl
  try {
    mongoUrl = new URL(process.env.MONGODB_URL || '')
  } catch {
    throw new Error('MONGODB_URL must be a valid local MongoDB URI')
  }
  const uriHost = normalizeHost(mongoUrl.hostname)
  if (mongoUrl.protocol !== 'mongodb:' || mongoUrl.hash
    || !['', '/'].includes(mongoUrl.pathname)
    || !LOOPBACK_HOSTS.has(uriHost)
    || uriHost !== expectedHost) {
    throw new Error('MONGODB_URL must target the configured local loopback host and must not select another database')
  }

  mongoUrl.pathname = `/${EXPECTED_DATABASE_NAME}`
  await mongoose.connect(mongoUrl.toString(), { serverSelectionTimeoutMS: 10000 })
  const actualDatabaseName = mongoose.connection.db?.databaseName
  const actualDatabaseHost = normalizeHost(mongoose.connection.host)
  if (actualDatabaseName !== EXPECTED_DATABASE_NAME || actualDatabaseHost !== expectedHost
    || !LOOPBACK_HOSTS.has(actualDatabaseHost)) {
    await mongoose.disconnect()
    throw new Error('Actual MongoDB connection does not match the dedicated local API test database and host')
  }
  return { databaseName: actualDatabaseName, databaseHost: actualDatabaseHost }
}

function validateRunMetadata(summary) {
  const metadata = summary?.feedbackLoadRun
  const envVus = Number(process.env.FEEDBACK_LOAD_VUS)
  const envIterationsPerVu = Number(process.env.FEEDBACK_LOAD_ITERATIONS_PER_VU || 5)
  const plannedByEnvironment = envVus * envIterationsPerVu
  const configuredDatabaseName = process.env.API_TEST_DATABASE_NAME

  if (!metadata || metadata.runId !== RUN_ID
    || String(metadata.hotelId || '').toLowerCase() !== HOTEL_ID.toLowerCase()) {
    throw new Error('The k6 summary RUN_ID or hotelId does not match the verifier environment')
  }
  if (![2, 5, 10, 20, 30].includes(envVus) || !Number.isSafeInteger(envIterationsPerVu)
    || envIterationsPerVu < 1 || envIterationsPerVu > 10) {
    throw new Error('Verifier environment must specify FEEDBACK_LOAD_VUS as 2, 5, 10, 20 or 30 and iterations per VU from 1 through 10')
  }
  if (metadata.vus !== envVus || metadata.iterationsPerVu !== envIterationsPerVu) {
    throw new Error('The k6 summary VUs or iterationsPerVu do not match the verifier environment')
  }
  if (metadata.databaseName !== EXPECTED_DATABASE_NAME
    || configuredDatabaseName !== EXPECTED_DATABASE_NAME) {
    throw new Error('The k6 summary and API verifier environment must select hotel_feedback_loadtest')
  }
  if (!Number.isSafeInteger(plannedByEnvironment) || plannedByEnvironment < 1 || plannedByEnvironment > 200
    || metadata.totalRequestsPlanned !== plannedByEnvironment) {
    throw new Error('The k6 summary totalRequestsPlanned does not match the VU and iteration settings')
  }
  return plannedByEnvironment
}

async function main() {
  assertConfiguration()
  const resultPath = path.resolve(RESULT_ARGUMENT)
  const summary = JSON.parse(await fs.readFile(resultPath, 'utf8'))
  const totalRequestsPlanned = validateRunMetadata(summary)

  const expectedSuccesses = metricCount(summary, 'feedback_write_successes')
  const failedWrites = metricCount(summary, 'feedback_write_failures')
  const completedIterations = metricCount(summary, 'iterations')
  const httpFailureRate = metricRate(summary, 'feedback_http_failure_rate')
  const completedWriteCount = expectedSuccesses + failedWrites
  const successfulAndFailedEqualPlanned = completedWriteCount === totalRequestsPlanned
  const iterationsEqualPlanned = completedIterations === totalRequestsPlanned

  const { databaseName, databaseHost } = await connectReadOnlyApiTestDatabase()

  const hotel = await Hotel.findById(HOTEL_ID).lean()
  if (!hotel) throw new Error('FEEDBACK_TEST_HOTEL_ID does not exist in the connected dedicated test database')

  const allHotelFeedback = await Feedback.find({ hotelId: HOTEL_ID }).select('ratings contact').lean()
  const runRecords = allHotelFeedback.filter((feedback) => String(feedback.contact || '').startsWith(RUN_CONTACT_PREFIX))
  const duplicateContactEntries = []
  const contacts = new Map()
  for (const feedback of runRecords) {
    const contact = String(feedback.contact || '')
    contacts.set(contact, (contacts.get(contact) || 0) + 1)
  }
  for (const [contact, count] of contacts.entries()) {
    if (count > 1) duplicateContactEntries.push({ contact, count })
  }

  const httpFailureCount = optionalMetricCount(summary, 'feedback_http_failures')
  const invalidResponseCount = optionalMetricCount(summary, 'feedback_invalid_responses')
  const expectedRunRecords = expectedSuccesses
  const missingRecords = Math.max(0, expectedRunRecords - runRecords.length)
  const unexpectedPersistedRecords = Math.max(0, runRecords.length - expectedRunRecords)

  const fields = ['overall', 'food', 'service', 'ambience']
  const actualAggregate = { totalReviews: allHotelFeedback.length, ratingsSummary: {} }
  for (const field of fields) {
    actualAggregate.ratingsSummary[field] = calculateAverageRating(allHotelFeedback, field)
  }
  const aggregateMismatches = []
  if (Number(hotel.totalReviews || 0) !== actualAggregate.totalReviews) {
    aggregateMismatches.push({ field: 'totalReviews', stored: Number(hotel.totalReviews || 0), actual: actualAggregate.totalReviews })
  }
  for (const field of fields) {
    const stored = Number(hotel.ratingsSummary?.[field] || 0)
    const actual = actualAggregate.ratingsSummary[field]
    if (stored !== actual) aggregateMismatches.push({ field: `ratingsSummary.${field}`, stored, actual })
  }

  const report = {
    runId: RUN_ID,
    hotelId: HOTEL_ID,
    databaseName,
    databaseHost,
    resultFile: resultPath,
    persistedRunRecords: runRecords.length,
    expectedSuccessfulWrites: expectedSuccesses,
    failedWrites,
    completedIterations,
    completedWriteCount,
    totalRequestsPlanned,
    runCompletionChecks: {
      successfulPlusFailedWritesEqualPlanned: successfulAndFailedEqualPlanned,
      completedIterationsEqualPlanned: iterationsEqualPlanned,
    },
    missingRecords,
    unexpectedPersistedRecords,
    duplicateContacts: duplicateContactEntries,
    httpFailures: httpFailureCount,
    httpFailureRate,
    invalidResponses: invalidResponseCount,
    aggregateMismatches,
    actualAggregate,
    storedAggregate: {
      totalReviews: Number(hotel.totalReviews || 0),
      ratingsSummary: Object.fromEntries(fields.map((field) => [field, Number(hotel.ratingsSummary?.[field] || 0)])),
    },
    passed: successfulAndFailedEqualPlanned && iterationsEqualPlanned
      && failedWrites === 0 && missingRecords === 0 && unexpectedPersistedRecords === 0
      && duplicateContactEntries.length === 0 && httpFailureCount === 0
      && httpFailureRate === 0
      && invalidResponseCount === 0 && aggregateMismatches.length === 0,
  }
  const outputDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../results/feedback')
  await fs.mkdir(outputDirectory, { recursive: true })
  const timestamp = new Date().toISOString().replace(/[-:.]/g, '')
  const outputPath = path.join(outputDirectory, `feedback-write-verify-${RUN_ID}-${timestamp}-${Math.random().toString(36).slice(2)}.json`)
  report.verificationResultFile = outputPath
  await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' })
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (!report.passed) process.exitCode = 1
}

main()
  .catch((error) => {
    process.stderr.write(`Feedback write verification failed: ${error.message}\n`)
    process.exitCode = 1
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect()
  })
