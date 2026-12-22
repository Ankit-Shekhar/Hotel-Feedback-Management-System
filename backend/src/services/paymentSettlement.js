import crypto from "crypto";
import mongoose from "mongoose";
import { ApiError } from "../utils/ApiErrors.js";
import { PaymentAttempt } from "../models/paymentAttempt.model.js";
import { PaymentRequest } from "../models/paymentRequest.model.js";
import { HotelDailyCounter } from "../models/hotelDailyCounter.model.js";
import { RazorpayWebhookEvent } from "../models/razorpayWebhookEvent.model.js";
import { getIstDateKey } from "../utils/payment.js";

const paymentCreatedAt = (payment) => {
	const seconds = Number(payment?.created_at);
	return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
};

const assertPaymentMatchesRequest = (request, order, payment) => {
	if (!request || !order || !payment
		|| payment.order_id !== request.razorpayOrderId
		|| order.id !== request.razorpayOrderId
		|| Number(payment.amount) !== request.amountPaise
		|| Number(order.amount) !== request.amountPaise
		|| payment.currency !== "INR" || order.currency !== "INR"
		|| String(order.notes?.paymentRequestId) !== String(request._id)
		|| String(order.notes?.hotelId) !== String(request.hotelId)) {
		throw new ApiError(409, "Razorpay payment does not match this hotel payment request");
	}
};

const upsertAttempt = async ({ request, payment, status, session, failure }) => {
	const createdAt = paymentCreatedAt(payment);
	if (!createdAt) throw new ApiError(502, "Razorpay payment is missing its creation timestamp");
	let attempt = await PaymentAttempt.findOne({ razorpayPaymentId: payment.id }).session(session);
	if (attempt && String(attempt.paymentRequestId) !== String(request._id)) {
		throw new ApiError(409, "Razorpay payment is already associated with another request");
	}
	if (!attempt) {
		attempt = new PaymentAttempt({
			paymentRequestId: request._id,
			razorpayPaymentId: payment.id,
			status,
			razorpayCreatedAt: createdAt,
			failureCode: failure?.code || null,
			failureDescription: failure?.description || null
		});
	} else {
		const terminal = ["CAPTURED", "REFUNDED"].includes(attempt.status);
		if (!terminal || ["CAPTURED", "REFUNDED"].includes(status)) attempt.status = status;
		attempt.failureCode = failure?.code || attempt.failureCode;
		attempt.failureDescription = failure?.description || attempt.failureDescription;
	}
	await attempt.save({ session });
	return { attempt, createdAt };
};

const applyCapturedPayment = async ({ request, order, payment, session, paidAt = new Date() }) => {
	assertPaymentMatchesRequest(request, order, payment);
	if (payment.status !== "captured" || order.status !== "paid") {
		throw new ApiError(409, "Razorpay has not confirmed a captured payment");
	}
	const { attempt, createdAt } = await upsertAttempt({ request, payment, status: "CAPTURED", session });
	if (createdAt > request.expiresAt) {
		request.status = "CANCELLED";
		request.successfulPaymentId = payment.id;
		await request.save({ session });
		return { request, accepted: false, reason: "Payment attempt started after QR expiry" };
	}

	if (request.customerNumber !== null && request.customerNumber !== undefined) {
		const previousPaymentId = request.successfulPaymentId;
		request.successfulPaymentId ||= payment.id;
		if (request.status !== "REFUNDED") request.status = "PAID";
		await request.save({ session });
		return { request, accepted: true, duplicatePayment: Boolean(previousPaymentId && previousPaymentId !== payment.id) };
	}

	const dateKey = getIstDateKey(paidAt);
	const counter = await HotelDailyCounter.findOneAndUpdate(
		{ hotelId: request.hotelId, dateKey },
		{ $inc: { lastNumber: 1 } },
		{ new: true, upsert: true, setDefaultsOnInsert: true, session }
	);
	request.customerNumber = counter.lastNumber;
	request.customerNumberDateKey = dateKey;
	request.successfulPaymentId = payment.id;
	request.status = "PAID";
	await request.save({ session });
	return { request, accepted: true, duplicatePayment: false };
};

const runTransactionWithCounterRetry = async (callback) => {
	for (let attempt = 0; attempt < 4; attempt += 1) {
		const session = await mongoose.startSession();
		try {
			let result;
			await session.withTransaction(async () => { result = await callback(session); });
			return result;
		} catch (error) {
			if (error?.code !== 11000 || attempt === 3) throw error;
		} finally {
			await session.endSession();
		}
	}
	throw new ApiError(503, "Could not allocate the next daily customer number");
};

export const confirmCapturedPayment = async ({ requestId, order, payment, paidAt = new Date() }) => {
	return runTransactionWithCounterRetry(async (session) => {
		const request = await PaymentRequest.findById(requestId).session(session);
		if (!request) throw new ApiError(404, "Payment request not found");
		return applyCapturedPayment({ request, order, payment, session, paidAt });
	});
};

const applyWebhookBusinessEvent = async ({ event, payload, request, order, payment, refund, session, eventCreatedAt }) => {
	if (!request || !payment) return null;
	assertPaymentMatchesRequest(request, order, payment);
	if (payment.status === "captured" && order.status === "paid" && event !== "refund.processed") {
		return applyCapturedPayment({ request, order, payment, session, paidAt: eventCreatedAt || new Date() });
	}

	if (event === "payment.authorized") {
		const { createdAt } = await upsertAttempt({ request, payment, status: "AUTHORIZED", session });
		if (createdAt <= request.expiresAt && !["PAID", "REFUNDED", "CANCELLED"].includes(request.status)) {
			request.status = "PAYMENT_PENDING";
			await request.save({ session });
		}
		return { request, accepted: createdAt <= request.expiresAt };
	}

	if (event === "payment.failed") {
		const failure = payload?.payment?.entity?.error_code
			? { code: payload.payment.entity.error_code, description: payload.payment.entity.error_description }
			: null;
		const { createdAt } = await upsertAttempt({ request, payment, status: "FAILED", session, failure });
		const pendingAttempts = await PaymentAttempt.countDocuments({
			paymentRequestId: request._id,
			status: "AUTHORIZED",
			razorpayCreatedAt: { $lte: request.expiresAt }
		}).session(session);
		if (request.status !== "PAID" && request.status !== "REFUNDED") {
			request.status = pendingAttempts > 0
				? "PAYMENT_PENDING"
				: Date.now() >= request.expiresAt.getTime() ? "EXPIRED" : "OPEN";
		}
		await request.save({ session });
		return { request, accepted: createdAt <= request.expiresAt };
	}

	if (event === "order.paid") {
		return applyCapturedPayment({ request, order, payment, session, paidAt: eventCreatedAt || new Date() });
	}

	if (event === "refund.processed" && refund) {
		const attempt = await PaymentAttempt.findOne({ razorpayPaymentId: payment.id }).session(session);
		if (attempt && String(attempt.paymentRequestId) === String(request._id)) {
			attempt.status = "REFUNDED";
			attempt.refundId = refund.id;
			await attempt.save({ session });
		}
		request.status = "REFUNDED";
		request.refundId = refund.id;
		request.refundStatus = refund.status || "processed";
		await request.save({ session });
		return { request, accepted: true };
	}

	return null;
};

export const processRazorpayWebhookEvent = async ({ eventId, event, payload, request, order, payment, refund, eventCreatedAt }) => {
	try {
		return await runTransactionWithCounterRetry(async (session) => {
			const [webhookEvent] = await RazorpayWebhookEvent.create([{
				eventId,
				event,
				paymentRequestId: request?._id || null
			}], { session });
			const result = await applyWebhookBusinessEvent({
				event, payload, request, order, payment, refund, session, eventCreatedAt
			});
			webhookEvent.processedAt = new Date();
			await webhookEvent.save({ session });
			return result;
		});
	} catch (error) {
		if (error?.code === 11000) return { duplicateEvent: true };
		throw error;
	}
};

export const verifyRazorpayHmac = (rawBody, receivedSignature, secret) => {
	if (!Buffer.isBuffer(rawBody) || typeof receivedSignature !== "string") return false;
	const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
	let received;
	try { received = Buffer.from(receivedSignature, "hex"); } catch { return false; }
	return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};

export const verifyCheckoutHmac = ({ orderId, paymentId, signature, secret }) => {
	if (typeof signature !== "string") return false;
	const expected = crypto.createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest();
	let received;
	try { received = Buffer.from(signature, "hex"); } catch { return false; }
	return received.length === expected.length && crypto.timingSafeEqual(received, expected);
};
