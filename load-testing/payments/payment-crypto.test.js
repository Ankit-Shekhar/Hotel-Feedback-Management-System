import assert from 'node:assert/strict'
import { after, test as nodeTest } from 'node:test'
import crypto from 'node:crypto'
import { verifyCheckoutHmac, verifyRazorpayHmac } from '../../backend/src/services/paymentSettlement.js'
import { createNodeTestReporter } from '../utils/node-test-report.js'

const report = createNodeTestReporter(nodeTest, 'payments/unit-integration')
after(report.writeSummary)
const test = report.test

test('checkout HMAC accepts a valid order/payment signature and rejects tampering', () => {
  const secret = 'offline-payment-signature-test-secret'
  const orderId = 'order_test_fixture'
  const paymentId = 'pay_test_fixture'
  const signature = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex')

  assert.equal(verifyCheckoutHmac({ orderId, paymentId, signature, secret }), true)
  assert.equal(verifyCheckoutHmac({ orderId, paymentId: 'pay_other', signature, secret }), false)
  assert.equal(verifyCheckoutHmac({ orderId, paymentId, signature, secret: 'wrong-secret' }), false)
})

test('webhook HMAC requires the exact raw body bytes and rejects invalid signatures', () => {
  const secret = 'offline-webhook-signature-test-secret'
  const rawBody = Buffer.from('{"event":"loadtest.event","payload":{}}', 'utf8')
  const signature = crypto.createHmac('sha256', secret).update(rawBody).digest('hex')

  assert.equal(verifyRazorpayHmac(rawBody, signature, secret), true)
  assert.equal(verifyRazorpayHmac(Buffer.from(`${rawBody.toString()} `), signature, secret), false)
  assert.equal(verifyRazorpayHmac(rawBody, 'not-a-hex-signature', secret), false)
})
