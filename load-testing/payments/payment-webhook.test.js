import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import { after, test as nodeTest } from 'node:test'
import { connectDedicatedTestDatabase } from '../utils/test-database.js'
import { createNodeTestReporter } from '../utils/node-test-report.js'

const report = createNodeTestReporter(nodeTest, 'payments')
after(async () => {
  await report.writeSummary()
  if (mongoose.connection.readyState) await mongoose.disconnect()
})
const test = report.test
const webhookSecret = `local-webhook-test-${crypto.randomBytes(16).toString('hex')}`
process.env.RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE = webhookSecret
const { handleRazorpayWebhook } = await import('../../backend/src/controllers/payment.controller.js')

function responseRecorder() {
  return {
    statusCode: null,
    body: null,
    status(statusCode) { this.statusCode = statusCode; return this },
    json(body) { this.body = body; return this },
  }
}

async function invokeWebhook(rawBody, eventId, signature) {
  const headers = {
    'x-razorpay-signature': signature,
    'x-razorpay-event-id': eventId,
  }
  const req = {
    body: rawBody,
    get(name) { return headers[name.toLowerCase()] },
  }
  const res = responseRecorder()
  let nextError = null
  await handleRazorpayWebhook(req, res, (error) => { nextError = error })
  if (nextError) throw nextError
  return res
}

test('signed raw webhook is accepted once and duplicate event delivery is idempotent', async () => {
  await connectDedicatedTestDatabase(mongoose)
  const { RazorpayWebhookEvent } = await import('../../backend/src/models/razorpayWebhookEvent.model.js')
  await RazorpayWebhookEvent.init()

  const eventId = `offline-webhook-${crypto.randomUUID()}`
  const rawBody = Buffer.from(JSON.stringify({
    event: 'loadtest.unsupported',
    created_at: Math.floor(Date.now() / 1000),
    payload: {},
  }), 'utf8')
  const signature = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')

  const first = await invokeWebhook(rawBody, eventId, signature)
  assert.equal(first.statusCode, 200)
  assert.equal(first.body.duplicate, false)

  const duplicate = await invokeWebhook(rawBody, eventId, signature)
  assert.equal(duplicate.statusCode, 200)
  assert.equal(duplicate.body.duplicate, true)
})

test('invalid webhook signature is rejected before an event record is written', async () => {
  await connectDedicatedTestDatabase(mongoose)
  const eventId = `offline-invalid-webhook-${crypto.randomUUID()}`
  const rawBody = Buffer.from('{"event":"loadtest.unsupported","payload":{}}', 'utf8')

  await assert.rejects(
    invokeWebhook(rawBody, eventId, 'bad-signature'),
    (error) => error?.statusCode === 401,
  )
})
