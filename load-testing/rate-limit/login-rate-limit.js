import http from 'k6/http'
import { check } from 'k6'
import { Counter, Rate } from 'k6/metrics'
import { requireNonProductionTarget, requireRateLimitApproval, resultSummary } from '../utils/k6-safety.js'

const BASE_URL = requireNonProductionTarget()
requireRateLimitApproval()

const allowedRequests = new Counter('rate_limit_first_100_passed')
const allowedChecks = new Rate('rate_limit_first_100_check_rate')
const exceededChecks = new Rate('rate_limit_request_101_check_rate')
let expectedResetHeader = null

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
    let body = null
    try { body = response.json() } catch { /* response checks report malformed JSON */ }
    const limit = Number(response.headers['X-RateLimit-Limit'] || response.headers['x-ratelimit-limit'] || 0)
    const remaining = Number(response.headers['X-RateLimit-Remaining'] || response.headers['x-ratelimit-remaining'] || -1)
    const reset = response.headers['X-RateLimit-Reset'] || response.headers['x-ratelimit-reset'] || ''
    const resetTime = Date.parse(reset)
    if (requestNumber === 1) expectedResetHeader = String(reset)
    const validReset = Number.isFinite(resetTime) && resetTime > Date.now() && String(reset) === expectedResetHeader
    const passed = response.status === 400
      && body?.success === false
      && body?.statusCode === 400
      && body?.message === 'Username and password are required'
      && limit === 100
      && remaining === 100 - requestNumber
      && validReset
    if (passed) allowedRequests.add(1)
    allowedChecks.add(passed)
    check(response, {
      [`login request ${requestNumber} passes limiter and reaches manager validation`]: () => response.status === 400
        && body?.success === false
        && body?.statusCode === 400
        && body?.message === 'Username and password are required',
      [`login request ${requestNumber} has correct limiter limit and remaining headers`]: () => limit === 100
        && remaining === 100 - requestNumber,
      [`login request ${requestNumber} has the same valid reset header`]: () => validReset,
    })
    return
  }

  const retryAfter = Number(response.headers['Retry-After'] || response.headers['retry-after'] || 0)
  let body = null
  try { body = response.json() } catch { /* response checks report malformed JSON */ }
  const passed = response.status === 429
    && Number.isInteger(retryAfter)
    && retryAfter > 0
    && retryAfter <= 900
    && body?.success === false
    && body?.statusCode === 429
  exceededChecks.add(passed)
  check(response, {
    'login request 101 receives HTTP 429': (res) => res.status === 429,
    'login request 101 returns the expected limiter error body': () => body?.success === false
      && body?.statusCode === 429
      && body?.message === 'Too many login requests from this IP. Please try again later.',
    'login request 101 includes a positive Retry-After': () => retryAfter > 0,
  })
}

export function handleSummary(data) {
  return resultSummary(data, 'rate-limit', 'login-rate-limit-101')
}
