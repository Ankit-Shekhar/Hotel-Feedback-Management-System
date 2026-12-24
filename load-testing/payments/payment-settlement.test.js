import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import { after, test as nodeTest } from 'node:test'
import { confirmCapturedPayment, processRazorpayWebhookEvent } from '../../backend/src/services/paymentSettlement.js'
import { getIstDateKey } from '../../backend/src/utils/payment.js'
import { connectDedicatedTestDatabase } from '../utils/test-database.js'
import { createNodeTestReporter } from '../utils/node-test-report.js'

const report = createNodeTestReporter(nodeTest, 'payments/unit-integration')
after(async () => {
  await report.writeSummary()
  if (mongoose.connection.readyState) await mongoose.disconnect()
})
const test = report.test

async function prepareModels() {
  await connectDedicatedTestDatabase(mongoose)
  const { PaymentRequest } = await import('../../backend/src/models/paymentRequest.model.js')
  const { PaymentAttempt } = await import('../../backend/src/models/paymentAttempt.model.js')
  const { HotelDailyCounter } = await import('../../backend/src/models/hotelDailyCounter.model.js')
  const { RazorpayWebhookEvent } = await import('../../backend/src/models/razorpayWebhookEvent.model.js')
  await Promise.all([
    PaymentRequest.init(),
    PaymentAttempt.init(),
    HotelDailyCounter.init(),
    RazorpayWebhookEvent.init(),
  ])
  return { PaymentRequest, PaymentAttempt, HotelDailyCounter, RazorpayWebhookEvent }
}

async function createCapturedPayment(PaymentRequest, hotelId, expiresAt) {
  const requestKey = `loadtest-${crypto.randomUUID()}`
  const orderId = `order_test_${crypto.randomUUID()}`
  const paymentId = `pay_test_${crypto.randomUUID()}`
  const amountPaise = 1250
  const request = await PaymentRequest.create({
    hotelId,
    staffName: 'Settlement Test',
    amountPaise,
    currency: 'INR',
    status: 'OPEN',
    requestKey,
    razorpayOrderId: orderId,
    expiresAt,
  })
  const order = {
    id: orderId,
    amount: amountPaise,
    currency: 'INR',
    status: 'paid',
    notes: { paymentRequestId: String(request._id), hotelId: String(hotelId) },
  }
  const payment = {
    id: paymentId,
    order_id: orderId,
    amount: amountPaise,
    currency: 'INR',
    status: 'captured',
    created_at: Math.floor(Date.now() / 1000),
  }
  return { request, order, payment }
}

test('simultaneous captured settlements allocate unique consecutive numbers', async () => {
  const { PaymentRequest, HotelDailyCounter } = await prepareModels()
  const hotelId = new mongoose.Types.ObjectId()
  const paidAt = new Date()
  const expiresAt = new Date(Date.now() + 5 * 60 * 1000)
  const paymentCount = 8
  const fixtures = []
  for (let index = 0; index < paymentCount; index += 1) {
    fixtures.push(await createCapturedPayment(PaymentRequest, hotelId, expiresAt))
  }

  let readyCount = 0
  let releaseSettlements
  const settlementBarrier = new Promise((resolve) => { releaseSettlements = resolve })
  const simultaneousSettlements = fixtures.map(async ({ request, order, payment }) => {
    readyCount += 1
    if (readyCount === paymentCount) releaseSettlements()
    await settlementBarrier
    return confirmCapturedPayment({ requestId: request._id, order, payment, paidAt })
  })
  const settlementResults = await Promise.all(simultaneousSettlements)
  assert.equal(settlementResults.length, paymentCount)

  const settled = await PaymentRequest.find({ _id: { $in: fixtures.map(({ request }) => request._id) } })
    .select('customerNumber customerNumberDateKey status')
    .lean()
  const numbers = settled.map((request) => request.customerNumber).sort((a, b) => a - b)
  assert.equal(settled.length, paymentCount)
  assert.ok(numbers.every(Number.isInteger))
  assert.deepEqual(numbers, Array.from({ length: paymentCount }, (_, index) => index + 1))
  assert.equal(new Set(numbers).size, paymentCount)
  assert.ok(settled.every((request) => request.status === 'PAID'))
  assert.ok(settled.every((request) => request.customerNumberDateKey === getIstDateKey(paidAt)))

  const counter = await HotelDailyCounter.findOne({ hotelId, dateKey: getIstDateKey(paidAt) }).lean()
  assert.equal(counter.lastNumber, paymentCount)
})

test('repeated settlement and duplicate webhook event do not allocate another number', async () => {
  const { PaymentRequest, HotelDailyCounter } = await prepareModels()
  const hotelId = new mongoose.Types.ObjectId()
  const paidAt = new Date()
  const fixture = await createCapturedPayment(PaymentRequest, hotelId, new Date(Date.now() + 5 * 60 * 1000))

  await confirmCapturedPayment({ requestId: fixture.request._id, ...fixture, paidAt })
  const first = await PaymentRequest.findById(fixture.request._id).lean()
  let counter = await HotelDailyCounter.findOne({ hotelId, dateKey: getIstDateKey(paidAt) }).lean()
  assert.equal(counter.lastNumber, 1)
  await confirmCapturedPayment({ requestId: fixture.request._id, ...fixture, paidAt })
  counter = await HotelDailyCounter.findOne({ hotelId, dateKey: getIstDateKey(paidAt) }).lean()
  assert.equal(counter.lastNumber, 1)

  const webhookArgs = {
    eventId: `loadtest-event-${crypto.randomUUID()}`,
    event: 'order.paid',
    payload: {},
    request: await PaymentRequest.findById(fixture.request._id),
    order: fixture.order,
    payment: fixture.payment,
    eventCreatedAt: paidAt,
  }
  await processRazorpayWebhookEvent(webhookArgs)
  counter = await HotelDailyCounter.findOne({ hotelId, dateKey: getIstDateKey(paidAt) }).lean()
  assert.equal(counter.lastNumber, 1)
  const duplicateWebhook = await processRazorpayWebhookEvent(webhookArgs)
  const final = await PaymentRequest.findById(fixture.request._id).lean()
  counter = await HotelDailyCounter.findOne({ hotelId, dateKey: getIstDateKey(paidAt) }).lean()

  assert.equal(duplicateWebhook.duplicateEvent, true)
  assert.equal(final.customerNumber, first.customerNumber)
  assert.equal(counter.lastNumber, 1)
})
