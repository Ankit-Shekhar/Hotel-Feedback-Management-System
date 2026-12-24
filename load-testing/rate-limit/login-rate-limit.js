import http from 'k6/http'
import { check } from 'k6'
import { Counter, Rate } from 'k6/metrics'
import { requireNonProductionTarget, resultSummary } from '../utils/k6-safety.js'

const BASE_URL = requireNonProductionTarget()
if (__ENV.ALLOW_RATE_LIMIT_TEST !== 'YES') {
  throw new Error('The 101-request limiter test requires ALLOW_RATE_LIMIT_TEST=YES')
}
if ((__ENV.TEST_ENV || '').toLowerCase() === 'staging' && __ENV.ALLOW_STAGING_RATE_LIMIT_TEST !== 'YES') {
  throw new Error('Staging limiter tests require ALLOW_STAGING_RATE_LIMIT_TEST=YES')
}

const allowedRequests = new Counter('rate_limit_first_100_allowed')
const allowedChecks = new Rate('rate_limit_first_100_check_rate')
const exceededChecks = new Rate('rate_limit_request_101_check_rate')

export const options = {
  vus: 1,
  iterations: 101,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
}

export default function () {
  const requestNumber = __ITER + 1
  const response = http.post(`${BASE_URL}/api/managers/login`, JSON.stringify({}), {
    headers: { 'Content-Type': 'application/json' },
    tags: { endpoint: 'manager_login_rate_limit', rateLimitRequest: String(requestNumber) },
    responseCallback: http.expectedStatuses(400, 429),
  })

  if (requestNumber <= 100) {
    const passed = response.status === 400
    allowedRequests.add(passed ? 1 : 0)
    allowedChecks.add(passed)
    check(response, {
      [`login request ${requestNumber} passes the limiter and reaches validation`]: (res) => res.status === 400,
    })
    return
  }

  const retryAfter = Number(response.headers['Retry-After'] || response.headers['retry-after'] || 0)
  const passed = response.status === 429 && retryAfter > 0
  exceededChecks.add(passed)
  check(response, {
    'login request 101 receives HTTP 429': (res) => res.status === 429,
    'login request 101 includes a positive Retry-After': () => retryAfter > 0,
  })
}

export function handleSummary(data) {
  return resultSummary(data, 'rate-limit', 'login-rate-limit-101')
}
