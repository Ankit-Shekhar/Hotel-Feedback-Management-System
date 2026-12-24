import http from 'k6/http'
import { check } from 'k6'
import { requireNonProductionTarget, resultSummary } from '../utils/k6-safety.js'

const BASE_URL = requireNonProductionTarget()
const HOTEL_ID = __ENV.FEEDBACK_TEST_HOTEL_ID || ''
if (!/^[a-f\d]{24}$/i.test(HOTEL_ID)) {
  throw new Error('FEEDBACK_TEST_HOTEL_ID must be a dedicated test hotel ObjectId')
}

export const options = {
  vus: 1,
  iterations: 1,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
}

const validPayload = () => ({
  hotelId: HOTEL_ID,
  userName: 'Validation Probe',
  contact: `validation-${Date.now()}-${Math.floor(Math.random() * 1_000_000_000)}`,
  ratings: { overall: 4, food: 4, service: 4, ambience: 4 },
  suggestion: 'Validation test; expected to be rejected before database writes.',
})

const cases = [
  ['missing hotelId', (body) => { delete body.hotelId }],
  ['missing userName', (body) => { delete body.userName }],
  ['missing contact', (body) => { delete body.contact }],
  ['missing ratings', (body) => { delete body.ratings }],
  ['missing one rating', (body) => { delete body.ratings.food }],
  ['rating below range', (body) => { body.ratings.overall = 0 }],
  ['rating above range', (body) => { body.ratings.food = 6 }],
  ['rating with wrong type', (body) => { body.ratings.service = '5' }],
  ['missing suggestion', (body) => { delete body.suggestion }],
  ['blank suggestion', (body) => { body.suggestion = '   ' }],
  ['suggestion over 500 characters', (body) => { body.suggestion = 'x'.repeat(501) }],
  ['contact with wrong type', (body) => { body.contact = 12345 }],
  ['userName with wrong type', (body) => { body.userName = 12345 }],
  ['hotelId with wrong type', (body) => { body.hotelId = 12345 }],
]

export default function () {
  for (const [name, mutate] of cases) {
    const body = validPayload()
    mutate(body)
    const response = http.post(`${BASE_URL}/api/feedback`, JSON.stringify(body), {
      headers: { 'Content-Type': 'application/json' },
      tags: { endpoint: 'feedback_submit', testCase: name },
      responseCallback: http.expectedStatuses(400),
    })

    let responseBody = null
    try { responseBody = response.json() } catch { /* captured by check below */ }
    check(response, {
      [`${name} returns HTTP 400`]: (res) => res.status === 400,
      [`${name} returns the API error envelope`]: () => responseBody?.success === false
        && responseBody?.statusCode === 400,
    })
  }
}

export function handleSummary(data) {
  return resultSummary(data, 'feedback', 'feedback-validation')
}
