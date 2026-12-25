import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { after, test as nodeTest } from 'node:test'

const backendRequire = createRequire(
  new URL('../../backend/package.json', import.meta.url)
)

const mongoose = backendRequire('mongoose')

import { getRazorpayClient } from '../../backend/src/utils/payment.js'
import { connectDedicatedTestDatabase } from '../utils/test-database.js'
import { createNodeTestReporter } from '../utils/node-test-report.js'

const report = createNodeTestReporter(nodeTest, 'payments/unit-integration')

after(async () => {
  await report.writeSummary()

  if (mongoose.connection.readyState) {
    await mongoose.disconnect()
  }
})

const test = report.test

const webhookSecret = `local-webhook-test-${crypto.randomBytes(16).toString('hex')}`
process.env.RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE = webhookSecret
process.env.RAZORPAY_API_KEY_TEST_ONLY_MODE = 'rzp_test_offline_mock'
process.env.RAZORPAY_API_SECRET_TEST_ONLY_MODE = 'offline-mock-secret'

test('webhook route preserves raw bytes, verifies signatures, and deduplicates event IDs with mocked Razorpay responses', async () => {
  await connectDedicatedTestDatabase(mongoose)

  const { PaymentRequest } = await import('../../backend/src/models/paymentRequest.model.js')
  const { PaymentAttempt } = await import('../../backend/src/models/paymentAttempt.model.js')
  const { RazorpayWebhookEvent } = await import('../../backend/src/models/razorpayWebhookEvent.model.js')

  await Promise.all([
    PaymentRequest.init(),
    PaymentAttempt.init(),
    RazorpayWebhookEvent.init(),
  ])

  const hotelId = new mongoose.Types.ObjectId()
  const orderId = `order_test_${crypto.randomUUID()}`
  const paymentId = `pay_test_${crypto.randomUUID()}`

  const request = await PaymentRequest.create({
    hotelId,
    staffName: 'Webhook Route Test',
    amountPaise: 1250,
    currency: 'INR',
    status: 'OPEN',
    requestKey: `webhook-route-${crypto.randomUUID()}`,
    razorpayOrderId: orderId,
    expiresAt: new Date(Date.now() + 5 * 60 * 1000),
  })

  const client = getRazorpayClient()
  const originalPaymentFetch = client.payments.fetch
  const originalOrderFetch = client.orders.fetch

  let paymentFetchCount = 0
  let orderFetchCount = 0

  client.payments.fetch = async (id) => {
    paymentFetchCount += 1
    assert.equal(id, paymentId)

    return {
      id: paymentId,
      order_id: orderId,
      amount: 1250,
      currency: 'INR',
      status: 'authorized',
      created_at: Math.floor(Date.now() / 1000),
    }
  }

  client.orders.fetch = async (id) => {
    orderFetchCount += 1
    assert.equal(id, orderId)

    return {
      id: orderId,
      amount: 1250,
      currency: 'INR',
      status: 'created',
      notes: {
        paymentRequestId: String(request._id),
        hotelId: String(hotelId),
      },
    }
  }

  const { app } = await import('../../backend/src/app.js')
  const server = createServer(app)

  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(0, '127.0.0.1', resolve)
    })

    const address = server.address()
    const url = `http://127.0.0.1:${address.port}/api/payments/webhook`
    const eventId = `webhook-route-event-${crypto.randomUUID()}`

    // Keep these exact bytes for both signature generation and the HTTP request.
    const rawBody = Buffer.from(JSON.stringify({
      event: 'payment.authorized',
      created_at: Math.floor(Date.now() / 1000),
      payload: { payment: { entity: { id: paymentId } } },
    }), 'utf8')

    const signature = crypto
      .createHmac('sha256', webhookSecret)
      .update(rawBody)
      .digest('hex')

    const sendWebhook = (eventSignature, id = eventId) => fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Razorpay-Signature': eventSignature,
        'x-razorpay-event-id': id,
      },
      body: rawBody,
    })

    const acceptedResponse = await sendWebhook(signature)
    const acceptedBody = await acceptedResponse.json()

    assert.equal(acceptedResponse.status, 200)
    assert.equal(acceptedBody.duplicate, false)

    const duplicateResponse = await sendWebhook(signature)
    const duplicateBody = await duplicateResponse.json()

    assert.equal(duplicateResponse.status, 200)
    assert.equal(duplicateBody.duplicate, true)

    const invalidEventId = `invalid-${eventId}`
    const invalidResponse = await sendWebhook('00'.repeat(32), invalidEventId)
    const invalidBody = await invalidResponse.json()

    assert.equal(invalidResponse.status, 401)
    assert.equal(invalidBody.success, false)
    assert.equal(invalidBody.statusCode, 401)

    assert.equal(paymentFetchCount, 2)
    assert.equal(orderFetchCount, 2)

    const storedEventCount = await RazorpayWebhookEvent.countDocuments({ eventId })
    assert.equal(storedEventCount, 1)

    const invalidEventCount = await RazorpayWebhookEvent.countDocuments({
      eventId: invalidEventId,
    })
    assert.equal(invalidEventCount, 0)

    const updatedRequest = await PaymentRequest.findById(request._id).lean()
    assert.equal(updatedRequest.status, 'PAYMENT_PENDING')
  } finally {
    const serverClose = new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })

    if (typeof server.closeIdleConnections === 'function') {
      server.closeIdleConnections()
    }

    await serverClose

    client.payments.fetch = originalPaymentFetch
    client.orders.fetch = originalOrderFetch
  }
})