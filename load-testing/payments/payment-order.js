import http from 'k6/http'
import { check, fail } from 'k6'
import { requireMutationApproval, requireNonProductionTarget, resultSummary, verifyConnectedTestDatabase } from '../utils/k6-safety.js'
import { parseEnv } from '../utils/env.js'

const BASE_URL = requireNonProductionTarget()
requireMutationApproval()
if (__ENV.ALLOW_RAZORPAY_TEST_ORDER !== 'YES') {
  throw new Error('Razorpay order integration requires ALLOW_RAZORPAY_TEST_ORDER=YES')
}

const testEnv = parseEnv(open('../.env.tests'))
const STAFF_NAME = __ENV.STAFF_NAME || testEnv.staff_name
const STAFF_HOTEL_ID = __ENV.STAFF_HOTEL_ID || testEnv.hotel_id_for_staff
const STAFF_PASSWORD = __ENV.STAFF_PASSWORD || testEnv.staff_common_password
const TEST_HOTEL_ID = __ENV.PAYMENT_TEST_HOTEL_ID || ''
const AMOUNT_INR = __ENV.PAYMENT_TEST_AMOUNT_INR || '1.00'
if (!STAFF_NAME || !STAFF_HOTEL_ID || !STAFF_PASSWORD) {
  throw new Error('Staff credentials are missing from load-testing/.env.tests')
}
if (!/^[a-f\d]{24}$/i.test(TEST_HOTEL_ID) || STAFF_HOTEL_ID !== TEST_HOTEL_ID) {
  throw new Error('PAYMENT_TEST_HOTEL_ID must match the dedicated staff test hotel ID')
}

export const options = {
  vus: 1,
  iterations: 1,
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
}

export function setup() {
  verifyConnectedTestDatabase(BASE_URL)
  const response = http.post(`${BASE_URL}/api/staff/login`, JSON.stringify({
    name: STAFF_NAME,
    hotelId: STAFF_HOTEL_ID,
    password: STAFF_PASSWORD,
  }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { endpoint: 'staff_login_for_test_order' },
  })

  let token = ''
  try { token = response.json('data.token') || '' } catch { /* fail below without exposing response data */ }
  if (response.status !== 200 || !token) fail('Staff test login failed; no payment order was created')
  return { token }
}

export default function (data) {
  const idempotencyKey = `k6-order-test-${Date.now()}-${__VU}-${__ITER}`
  const orderUrl = `${BASE_URL}/api/payments/staff/requests`
  const requestBody = JSON.stringify({ amountInr: AMOUNT_INR })
  const requestOptions = {
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.token}`,
      'Idempotency-Key': idempotencyKey,
    },
    tags: { endpoint: 'razorpay_test_order_create' },
  }
  const response = http.post(orderUrl, requestBody, requestOptions)

  let body = null
  try { body = response.json() } catch { /* checks report a malformed response */ }
  check(response, {
    'test order returns HTTP 201': (res) => res.status === 201,
    'server returns a Razorpay test key': () => body?.data?.keyId?.startsWith('rzp_test_') === true,
    'order response matches amount and status': () => body?.success === true
      && body?.data?.paymentRequest?.status === 'OPEN'
      && body?.data?.paymentRequest?.amountPaise === Math.round(Number(AMOUNT_INR) * 100)
      && Boolean(body?.data?.orderId),
  })

  if (response.status !== 201 || !body?.data?.paymentRequest?._id || !body?.data?.orderId) return

  const retry = http.post(orderUrl, requestBody, {
    ...requestOptions,
    tags: { endpoint: 'razorpay_test_order_idempotency' },
  })
  let retryBody = null
  try { retryBody = retry.json() } catch { /* checks report a malformed response */ }
  check(retry, {
    'repeated idempotency key returns HTTP 200': (res) => res.status === 200,
    'repeated idempotency key returns the same request and order': () => retryBody?.data?.paymentRequest?._id === body.data.paymentRequest._id
      && retryBody?.data?.orderId === body.data.orderId,
  })

  const invalidSignature = http.post(`${BASE_URL}/api/payments/requests/${body.data.paymentRequest._id}/verify`, JSON.stringify({
    razorpay_order_id: body.data.orderId,
    razorpay_payment_id: 'pay_test_invalid_signature_probe',
    razorpay_signature: '0'.repeat(64),
  }), {
    headers: { 'Content-Type': 'application/json' },
    tags: { endpoint: 'checkout_invalid_signature_rejection' },
    responseCallback: http.expectedStatuses(401),
  })
  check(invalidSignature, {
    'invalid checkout signature returns HTTP 401 before Razorpay lookup': (res) => res.status === 401,
  })
}

export function handleSummary(data) {
  return resultSummary(data, 'payments/performance', 'razorpay-test-order')
}
