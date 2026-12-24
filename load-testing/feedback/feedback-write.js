import http from 'k6/http'
import { check } from 'k6'
import { requireMutationApproval, requireNonProductionTarget, resultSummary, verifyConnectedTestDatabase } from '../utils/k6-safety.js'

const BASE_URL = requireNonProductionTarget()
requireMutationApproval()

const HOTEL_ID = __ENV.FEEDBACK_TEST_HOTEL_ID || ''
const ITERATIONS = Number(__ENV.FEEDBACK_ITERATIONS || 5)
if (!/^[a-f\d]{24}$/i.test(HOTEL_ID)) {
  throw new Error('FEEDBACK_TEST_HOTEL_ID must be the dedicated test hotel ObjectId')
}
if (!Number.isSafeInteger(ITERATIONS) || ITERATIONS < 1 || ITERATIONS > 10) {
  throw new Error('FEEDBACK_ITERATIONS must be an integer from 1 through 10')
}

export const options = {
  vus: 1,
  iterations: ITERATIONS,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
}

export function setup() {
  return { databaseName: verifyConnectedTestDatabase(BASE_URL) }
}

export default function () {
  const contact = `k6-feedback-${Date.now()}-${__VU}-${__ITER}-${Math.floor(Math.random() * 1_000_000_000)}`
  const response = http.post(`${BASE_URL}/api/feedback`, JSON.stringify({
    hotelId: HOTEL_ID,
    userName: `Load Test Guest ${__VU}-${__ITER}`,
    contact,
    ratings: { overall: 5, food: 4, service: 5, ambience: 4 },
    suggestion: `Controlled feedback test ${Date.now()}`,
  }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { endpoint: 'feedback_submit', testCase: 'valid_feedback' },
  })

  let body = null
  try { body = response.json() } catch { /* the check reports a non-JSON response */ }
  check(response, {
    'valid feedback returns HTTP 201': (res) => res.status === 201,
    'valid feedback response contains the created review': () => body?.success === true
      && Boolean(body?.data?._id)
      && String(body?.data?.hotelId) === HOTEL_ID,
  })
}

export function handleSummary(data) {
  return resultSummary(data, 'feedback', 'feedback-write')
}
