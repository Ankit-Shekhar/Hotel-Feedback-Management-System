import http from 'k6/http'
import { check } from 'k6'
import { Counter, Rate } from 'k6/metrics'
import {
  requireMutationApproval,
  requireNonProductionTarget,
  resultSummary,
  verifyConnectedTestDatabase,
} from '../utils/k6-safety.js'

const BASE_URL = requireNonProductionTarget()
requireMutationApproval()

const RUN_ID = String(__ENV.RUN_ID || '').trim()
const HOTEL_ID = String(__ENV.FEEDBACK_TEST_HOTEL_ID || '').trim()
const VUS = Number(__ENV.FEEDBACK_LOAD_VUS)
const ITERATIONS_PER_VU = Number(__ENV.FEEDBACK_LOAD_ITERATIONS_PER_VU || 5)
const RUN_CONTACT_PREFIX = `k6-feedback-load-${RUN_ID}-`
const INVOCATION_TOKEN = `${Date.now()}-${Math.floor(Math.random() * 1_000_000_000)}`

if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(RUN_ID)) {
  throw new Error('RUN_ID is required and must be a unique 1-64 character identifier using letters, digits, dot, underscore or hyphen')
}
if (!/^[a-f\d]{24}$/i.test(HOTEL_ID)) {
  throw new Error('FEEDBACK_TEST_HOTEL_ID must be the dedicated test hotel ObjectId')
}
if (![2, 5, 10, 20, 30].includes(VUS) || VUS > 30) {
  throw new Error('FEEDBACK_LOAD_VUS must select exactly one stage: 2, 5, 10, 20 or 30')
}
if (!Number.isSafeInteger(ITERATIONS_PER_VU) || ITERATIONS_PER_VU < 1 || ITERATIONS_PER_VU > 10) {
  throw new Error('FEEDBACK_LOAD_ITERATIONS_PER_VU must be an integer from 1 through 10')
}

const TOTAL_REQUESTS = VUS * ITERATIONS_PER_VU
if (!Number.isSafeInteger(TOTAL_REQUESTS) || TOTAL_REQUESTS > 200) {
  throw new Error('This run exceeds the maximum of 200 total feedback writes')
}

const writeSuccesses = new Counter('feedback_write_successes')
const writeFailures = new Counter('feedback_write_failures')
const httpFailures = new Counter('feedback_http_failures')
const httpFailureRate = new Rate('feedback_http_failure_rate')
const invalidResponses = new Counter('feedback_invalid_responses')
const writeSuccessRate = new Rate('feedback_write_success_rate')

export const options = {
  scenarios: {
    selected_feedback_write_stage: {
      executor: 'per-vu-iterations',
      vus: VUS,
      iterations: ITERATIONS_PER_VU,
      maxDuration: '2m',
    },
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)'],
  thresholds: {
    feedback_write_success_rate: ['rate==1'],
    feedback_write_failures: ['count==0'],
  },
}

function readFeedbackPage(page) {
  const response = http.get(`${BASE_URL}/api/feedback/hotel/${HOTEL_ID}?page=${page}&limit=5`, {
    tags: { endpoint: 'feedback_by_hotel', testCase: 'run_id_reuse_preflight' },
  })
  let body = null
  try { body = response.json() } catch { /* fail closed below */ }
  const data = body?.data
  if (response.status !== 200 || body?.success !== true || !Array.isArray(data?.feedbacks)
    || !Number.isSafeInteger(data?.pagination?.totalPages) || data.pagination.totalPages < 0) {
    throw new Error(`Cannot safely check RUN_ID reuse: feedback page ${page} did not return the expected response`)
  }
  return data
}

export function setup() {
  const databaseName = verifyConnectedTestDatabase(BASE_URL)

  const hotelResponse = http.get(`${BASE_URL}/api/hotels/${HOTEL_ID}`, {
    tags: { endpoint: 'hotel_detail', testCase: 'hotel_preflight' },
  })
  let hotelBody = null
  try { hotelBody = hotelResponse.json() } catch { /* fail closed below */ }
  if (hotelResponse.status !== 200 || hotelBody?.success !== true
    || String(hotelBody?.data?._id || '').toLowerCase() !== HOTEL_ID.toLowerCase()) {
    throw new Error('FEEDBACK_TEST_HOTEL_ID was not found in the connected dedicated test database; no writes were started')
  }

  const firstPage = readFeedbackPage(1)
  const totalPages = Math.max(1, firstPage.pagination.totalPages)
  let runIdAlreadyExists = firstPage.feedbacks.some((feedback) => String(feedback?.contact || '').startsWith(RUN_CONTACT_PREFIX))
  for (let page = 2; page <= totalPages && !runIdAlreadyExists; page += 1) {
    const data = readFeedbackPage(page)
    runIdAlreadyExists = data.feedbacks.some((feedback) => String(feedback?.contact || '').startsWith(RUN_CONTACT_PREFIX))
  }
  if (runIdAlreadyExists) {
    throw new Error('RUN_ID reuse rejected: feedback records with this RUN_ID already exist for the selected hotel')
  }

  return { databaseName, runId: RUN_ID, hotelId: HOTEL_ID, totalRequests: TOTAL_REQUESTS }
}

export default function () {
  const contact = `${RUN_CONTACT_PREFIX}${INVOCATION_TOKEN}-${__VU}-${__ITER}`
  const response = http.post(`${BASE_URL}/api/feedback`, JSON.stringify({
    hotelId: HOTEL_ID,
    userName: `Load Test ${RUN_ID}-${__VU}-${__ITER}`,
    contact,
    ratings: { overall: 5, food: 4, service: 5, ambience: 4 },
    suggestion: `Controlled feedback load run ${RUN_ID}`,
  }), {
    headers: { 'Content-Type': 'application/json' },
    redirects: 0,
    tags: { endpoint: 'feedback_submit', testCase: 'concurrent_valid_feedback', runId: RUN_ID },
  })

  let body = null
  try { body = response.json() } catch { /* reported as an invalid response */ }
  const statusOk = response.status === 201
  const responseOk = body?.success === true
    && Boolean(body?.data?._id)
    && String(body?.data?.hotelId || '').toLowerCase() === HOTEL_ID.toLowerCase()
    && body?.data?.contact === contact

  check(response, {
    'feedback write returns HTTP 201': () => statusOk,
    'feedback write returns matching created record': () => responseOk,
  })

  httpFailures.add(statusOk ? 0 : 1)
  httpFailureRate.add(statusOk ? 0 : 1)
  if (!responseOk) invalidResponses.add(1)
  const successful = statusOk && responseOk
  writeSuccessRate.add(successful ? 1 : 0)
  if (successful) {
    writeSuccesses.add(1)
  } else {
    writeFailures.add(1)
    console.error(`Feedback write failed: run=${RUN_ID}, vu=${__VU}, iteration=${__ITER}, status=${response.status}, validResponse=${responseOk}`)
  }
}

export function handleSummary(data) {
  const enriched = {
    ...data,
    feedbackLoadRun: {
      runId: RUN_ID,
      hotelId: HOTEL_ID,
      databaseName: 'hotel_feedback_loadtest',
      vus: VUS,
      iterationsPerVu: ITERATIONS_PER_VU,
      maximumIterationsPerVu: 10,
      totalRequestsPlanned: TOTAL_REQUESTS,
      automaticRetries: false,
      automaticStageProgression: false,
    },
  }
  return resultSummary(enriched, 'feedback', `feedback-write-load-${RUN_ID}`)
}
