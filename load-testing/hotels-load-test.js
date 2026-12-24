import http from 'k6/http'
import { check, sleep } from 'k6'
import { Counter, Rate, Trend } from 'k6/metrics'

const BASE_URL = (__ENV.BASE_URL || 'https://hotel-feedback-management-system.onrender.com').replace(/\/+$/, '')
const HOTEL_ID = __ENV.HOTEL_ID || '6b2a92a4bb6619199338d188'
const PROFILE = __ENV.PROFILE || 'baseline'
const MAX_VUS = Number(__ENV.MAX_VUS ?? 5)

if (!['baseline', 'numberOfVirtualUsers'].includes(PROFILE)) {
  throw new Error('PROFILE must be baseline or numberOfVirtualUsers')
}
if (!Number.isSafeInteger(MAX_VUS) || MAX_VUS < 1) {
  throw new Error('MAX_VUS must be a positive integer')
}

const endpointNames = [
  'health',
  'hotels_list',
  'nearby_hotels',
  'hotel_detail',
  'hotel_reviews_page_1',
  'recent_reviews_page_1',
]

const endpointMetrics = Object.fromEntries(endpointNames.map((name) => {
  const metricPrefix = `endpoint_${name}`
  return [name, {
    latency: new Trend(`${metricPrefix}_latency_ms`, true),
    requests: new Counter(`${metricPrefix}_requests`),
    failureCount: new Counter(`${metricPrefix}_failures`),
    failureRate: new Rate(`${metricPrefix}_failure_rate`),
  }]
}))

const midpointVUs = Math.max(1, Math.ceil(MAX_VUS / 2))
const rampStages = [
  { duration: '30s', target: midpointVUs },
  { duration: '60s', target: midpointVUs },
  { duration: '30s', target: MAX_VUS },
  { duration: '60s', target: MAX_VUS },
  { duration: '30s', target: 0 },
]

const readScenario = PROFILE === 'baseline'
  ? { executor: 'constant-vus', vus: 1, duration: '60s' }
  : { executor: 'ramping-vus', startVUs: 1, stages: rampStages, gracefulRampDown: '10s' }

export const options = {
  scenarios: {
    customer_public_api_reads: readScenario,
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
}

function parseJson(response) {
  try {
    return response.json()
  } catch {
    return null
  }
}

function hasExpectedBody(name, response) {
  const body = parseJson(response)
  if (!body || typeof body !== 'object') return false

  if (name === 'health') return body.success === true
  if (name === 'hotels_list' || name === 'nearby_hotels') return Array.isArray(body.data)
  if (name === 'hotel_detail') return String(body.data?._id || '') === HOTEL_ID
  if (name === 'hotel_reviews_page_1' || name === 'recent_reviews_page_1') {
    return Array.isArray(body.data?.feedbacks)
      && body.data?.pagination !== null
      && typeof body.data?.pagination === 'object'
  }
  return false
}

function get(name, path) {
  const response = http.get(`${BASE_URL}${path}`, {
    tags: { endpoint: name },
  })

  const statusIsOk = response.status === 200
  const transportError = response.status === 0
    || (response.error_code !== undefined && response.error_code !== 0)
  const responseStructureIsOk = hasExpectedBody(name, response)
  const requestSucceeded = statusIsOk && !transportError && responseStructureIsOk
  const failed = !requestSucceeded
  const metrics = endpointMetrics[name]
  metrics.latency.add(response.timings?.duration || 0, { endpoint: name })
  metrics.requests.add(1, { endpoint: name })
  metrics.failureCount.add(failed ? 1 : 0, { endpoint: name })
  metrics.failureRate.add(failed, { endpoint: name })

  check(response, {
    [`${name} returns HTTP 200`]: (res) => res.status === 200,
    [`${name} matches the API response structure`]: () => responseStructureIsOk,
  }, { endpoint: name })

  return response
}

export default function () {
  get('health', '/api/health')
  get('hotels_list', '/api/hotels')
  get('nearby_hotels', '/api/hotels/nearby?longitude=87.34321&latitude=23.51688&radiusKm=5')
  get('hotel_detail', `/api/hotels/${HOTEL_ID}`)
  get('hotel_reviews_page_1', `/api/feedback/hotel/${HOTEL_ID}?page=1&limit=5`)
  get('recent_reviews_page_1', '/api/feedback/recent?page=1&limit=5')

  sleep(1)
}

function metricValues(data, name) {
  return data.metrics[name]?.values || null
}

function createEndpointSummary(data) {
  return Object.fromEntries(endpointNames.map((endpoint) => {
    const prefix = `endpoint_${endpoint}`
    const requests = metricValues(data, `${prefix}_requests`)
    const failureCount = metricValues(data, `${prefix}_failures`)
    const failureRate = metricValues(data, `${prefix}_failure_rate`)
    const latency = metricValues(data, `${prefix}_latency_ms`)

    return [endpoint, {
      requestCount: requests?.count ?? 0,
      requestsPerSecond: requests?.rate ?? 0,
      failureCount: failureCount?.count ?? 0,
      failureRate: failureRate?.rate ?? 0,
      latencyMs: latency,
    }]
  }))
}

function safeFilenamePart(value) {
  const cleaned = String(value).trim().replace(/[^a-zA-Z0-9._-]+/g, '-')
  return cleaned.replace(/^-+|-+$/g, '') || 'customer-api'
}

export function handleSummary(data) {
  const resultName = safeFilenamePart(__ENV.RESULT_NAME || PROFILE)
  const timestamp = new Date().toISOString().replace(/[-:.]/g, '')
  const runSuffix = Math.random().toString(36).slice(2, 8)
  const filename = `load-testing/results/${resultName}-${timestamp}-${runSuffix}.json`
  const summary = {
    ...data,
    endpointSummary: createEndpointSummary(data),
  }

  return {
    [filename]: JSON.stringify(summary, null, 2),
  }
}
