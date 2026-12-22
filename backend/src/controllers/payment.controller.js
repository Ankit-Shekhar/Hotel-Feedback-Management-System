import crypto from "crypto";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Hotel } from "../models/hotel.model.js";
import { PaymentRequest } from "../models/paymentRequest.model.js";
import { PaymentAttempt } from "../models/paymentAttempt.model.js";
import { getRazorpayClient, getRazorpayTestKeyId, parseInrAmountToPaise, PAYMENT_REQUEST_TTL_MS } from "../utils/payment.js";
import { getRazorpayWebhookSecret } from "../utils/payment.js";
import { confirmCapturedPayment, processRazorpayWebhookEvent, verifyCheckoutHmac, verifyRazorpayHmac } from "../services/paymentSettlement.js";

const requestPayload = (request, hotel = null) => ({
	_id: request._id,
	status: request.status,
	hotel: hotel ? { _id: hotel._id, name: hotel.name } : undefined,
	amountPaise: request.amountPaise,
	currency: request.currency,
	expiresAt: request.expiresAt,
	customerNumber: request.customerNumber,
	customerNumberDateKey: request.customerNumberDateKey,
	feedbackId: request.feedbackId
});

const reconcileExpiredPaymentRequest = async (request, { force = false } = {}) => {
	const now = Date.now();
	if (now < request.expiresAt.getTime() || ["PAID", "REFUNDED", "CANCELLED", "EXPIRED"].includes(request.status)) return request;
	if (!force && request.lastReconciledAt && now - request.lastReconciledAt.getTime() < 5000) return request;
	request.lastReconciledAt = new Date(now);
	await request.save();

	let payments;
	try {
		const response = await getRazorpayClient().orders.fetchPayments(request.razorpayOrderId);
		payments = response?.items || [];
	} catch {
		throw new ApiError(502, "Unable to confirm the expired payment request with Razorpay");
	}

	let hasTimelyPending = false;
	let hasLateActiveAttempt = false;
	for (const item of payments) {
		const createdAtMs = Number(item.created_at) * 1000;
		if (["captured", "authorized", "created"].includes(item.status)) {
			let actualPayment;
			let actualOrder;
			try {
				const razorpay = getRazorpayClient();
				[actualPayment, actualOrder] = await Promise.all([
					razorpay.payments.fetch(item.id),
					razorpay.orders.fetch(request.razorpayOrderId)
				]);
			} catch {
				throw new ApiError(502, "Unable to confirm an existing payment attempt");
			}
			if (actualPayment.status === "captured" && actualOrder.status === "paid") {
				await confirmCapturedPayment({ requestId: request._id, order: actualOrder, payment: actualPayment, paidAt: new Date() });
				return PaymentRequest.findById(request._id);
			}
			if (createdAtMs <= request.expiresAt.getTime()) hasTimelyPending = true;
			else hasLateActiveAttempt = true;
		}
	}

	const refreshed = await PaymentRequest.findById(request._id);
	if (["PAID", "REFUNDED", "CANCELLED"].includes(refreshed.status)) return refreshed;
	refreshed.status = hasTimelyPending ? "PAYMENT_PENDING" : hasLateActiveAttempt ? "CANCELLED" : "EXPIRED";
	await refreshed.save();
	return refreshed;
};

const createPaymentRequest = async ({ hotelId, staffName, amountPaise, requestKey }) => {
	let paymentRequest;
	try {
		paymentRequest = await PaymentRequest.create({
			hotelId,
			staffName,
			amountPaise,
			currency: "INR",
			status: "CREATING",
			requestKey,
			expiresAt: new Date(Date.now() + PAYMENT_REQUEST_TTL_MS)
		});
	} catch (error) {
		if (error?.code !== 11000) throw error;
		const existing = await PaymentRequest.findOne({ hotelId, requestKey });
		if (existing?.razorpayOrderId) return existing;
		throw new ApiError(409, "This payment QR request is already being created");
	}

	try {
		const order = await getRazorpayClient().orders.create({
			amount: amountPaise,
			currency: "INR",
			receipt: `pr_${paymentRequest._id}`,
			notes: { paymentRequestId: String(paymentRequest._id), hotelId: String(hotelId) }
		});
		paymentRequest.razorpayOrderId = order.id;
		paymentRequest.expiresAt = new Date((order.created_at || Math.floor(Date.now() / 1000)) * 1000 + PAYMENT_REQUEST_TTL_MS);
		paymentRequest.status = "OPEN";
		await paymentRequest.save();
		return paymentRequest;
	} catch (error) {
		paymentRequest.status = "CANCELLED";
		await paymentRequest.save().catch(() => {});
		throw new ApiError(502, "Unable to create a Razorpay test order");
	}
};

export const createStaffPaymentRequest = asyncHandler(async (req, res) => {
	const amountPaise = parseInrAmountToPaise(req.body?.amountInr);
	const requestKey = req.get("Idempotency-Key");
	if (!requestKey || requestKey.length > 100) throw new ApiError(400, "A valid Idempotency-Key header is required");

	const hotel = await Hotel.findById(req.staff.hotel._id).select("_id name managerId");
	if (!hotel) throw new ApiError(404, "Staff hotel not found");
	const existing = await PaymentRequest.findOne({ hotelId: hotel._id, requestKey });
	if (existing) {
		if (existing.razorpayOrderId) {
			return res.status(200).json(new ApiResponse(200, "Existing payment QR request returned", {
				paymentRequest: requestPayload(existing, hotel),
				orderId: existing.razorpayOrderId,
				keyId: getRazorpayTestKeyId()
			}));
		}
		throw new ApiError(409, "This payment request is still being created");
	}

	const paymentRequest = await createPaymentRequest({
		hotelId: hotel._id,
		staffName: req.staff.name,
		amountPaise,
		requestKey
	});
	return res.status(201).json(new ApiResponse(201, "Five-minute payment request created", {
		paymentRequest: requestPayload(paymentRequest, hotel),
		orderId: paymentRequest.razorpayOrderId,
		keyId: getRazorpayTestKeyId()
	}));
});

export const getPublicPaymentRequest = asyncHandler(async (req, res) => {
	const paymentRequest = await PaymentRequest.findById(req.params.requestId);
	if (!paymentRequest) throw new ApiError(404, "Payment request not found");
	const hotel = await Hotel.findById(paymentRequest.hotelId).select("name");
	if (!hotel) throw new ApiError(404, "Hotel not found");
	const canStartAttempt = paymentRequest.status === "OPEN" && Date.now() < paymentRequest.expiresAt.getTime();
	return res.status(200).json(new ApiResponse(200, "Payment request retrieved", {
		paymentRequest: requestPayload(paymentRequest, hotel),
		canStartAttempt,
		orderId: canStartAttempt ? paymentRequest.razorpayOrderId : undefined,
		keyId: canStartAttempt ? getRazorpayTestKeyId() : undefined
	}));
});

export const getPaymentRequestStatus = asyncHandler(async (req, res) => {
	let paymentRequest = await PaymentRequest.findById(req.params.requestId);
	if (!paymentRequest) throw new ApiError(404, "Payment request not found");
	if (Date.now() >= paymentRequest.expiresAt.getTime() && ["OPEN", "PAYMENT_PENDING"].includes(paymentRequest.status)) {
		paymentRequest = await reconcileExpiredPaymentRequest(paymentRequest);
	}
	const attempts = await PaymentAttempt.find({ paymentRequestId: paymentRequest._id }).select("status razorpayCreatedAt");
	return res.status(200).json(new ApiResponse(200, "Payment status retrieved", {
		...requestPayload(paymentRequest),
		attempts,
		expired: Date.now() >= paymentRequest.expiresAt.getTime()
	}));
});

export const regenerateStaffPaymentRequest = asyncHandler(async (req, res) => {
	let previous = await PaymentRequest.findOne({ _id: req.params.requestId, hotelId: req.staff.hotel._id });
	if (!previous) throw new ApiError(404, "Payment request not found for this hotel");
	if (Date.now() < previous.expiresAt.getTime()) throw new ApiError(409, "This QR is still valid; rescan it if the payment failed");
	if (["PAID", "REFUNDED", "CANCELLED"].includes(previous.status)) {
		throw new ApiError(409, "This payment request cannot be regenerated");
	}
	if (!previous.razorpayOrderId) throw new ApiError(409, "The Razorpay order is not ready");
	previous = await reconcileExpiredPaymentRequest(previous, { force: true });
	if (["PAID", "REFUNDED", "PAYMENT_PENDING", "CANCELLED"].includes(previous.status)) {
		throw new ApiError(409, previous.status === "PAYMENT_PENDING"
			? "A timely payment is still pending or authorized; wait for its final status"
			: "The previous payment request cannot be replaced");
	}
	if (previous.status !== "EXPIRED") throw new ApiError(409, "The previous payment request is not ready to be replaced");
	const replacement = await createPaymentRequest({
		hotelId: previous.hotelId,
		staffName: req.staff.name,
		amountPaise: previous.amountPaise,
		requestKey: crypto.randomUUID()
	});
	return res.status(201).json(new ApiResponse(201, "Expired QR replaced with a new five-minute payment request", {
		paymentRequest: requestPayload(replacement, req.staff.hotel),
		orderId: replacement.razorpayOrderId,
		keyId: getRazorpayTestKeyId()
	}));
});

export const verifyCheckoutPayment = asyncHandler(async (req, res) => {
	const paymentRequest = await PaymentRequest.findById(req.params.requestId);
	if (!paymentRequest) throw new ApiError(404, "Payment request not found");
	const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
	if (!orderId || !paymentId || !signature || orderId !== paymentRequest.razorpayOrderId) {
		throw new ApiError(400, "Razorpay checkout response is incomplete or does not match the payment request");
	}
	const secret = process.env.RAZORPAY_API_SECRET_TEST_ONLY_MODE;
	if (!secret || !verifyCheckoutHmac({ orderId, paymentId, signature, secret })) {
		throw new ApiError(401, "Razorpay payment signature is invalid");
	}

	let payment;
	let order;
	try {
		const razorpay = getRazorpayClient();
		[payment, order] = await Promise.all([
			razorpay.payments.fetch(paymentId),
			razorpay.orders.fetch(orderId)
		]);
	} catch {
		throw new ApiError(502, "Unable to verify the payment with Razorpay");
	}
	if (payment.status === "captured" && order.status === "paid") {
		await confirmCapturedPayment({ requestId: paymentRequest._id, order, payment, paidAt: new Date() });
	} else if (payment.status === "authorized") {
		const paymentCreated = Number(payment.created_at) * 1000;
		if (paymentCreated <= paymentRequest.expiresAt.getTime()) {
			paymentRequest.status = "PAYMENT_PENDING";
			await paymentRequest.save();
		}
	} else if (payment.status === "failed") {
		const paymentCreated = Number(payment.created_at) * 1000;
		if (paymentCreated > paymentRequest.expiresAt.getTime() && Date.now() >= paymentRequest.expiresAt.getTime()) {
			paymentRequest.status = "EXPIRED";
			await paymentRequest.save();
		}
	}

	const updated = await PaymentRequest.findById(paymentRequest._id);
	return res.status(updated.status === "PAYMENT_PENDING" ? 202 : 200).json(new ApiResponse(200, "Payment result verified", {
		paymentRequest: requestPayload(updated),
		feedbackUrl: updated.status === "PAID" ? `/feedback?hotelId=${updated.hotelId}&paymentRequestId=${updated._id}` : null
	}));
});

export const handleRazorpayWebhook = asyncHandler(async (req, res) => {
	const signature = req.get("X-Razorpay-Signature");
	const eventId = req.get("x-razorpay-event-id");
	const rawBody = req.body;
	if (!Buffer.isBuffer(rawBody)) throw new ApiError(400, "Webhook raw body is unavailable");
	if (!signature || !verifyRazorpayHmac(rawBody, signature, getRazorpayWebhookSecret())) {
		throw new ApiError(401, "Razorpay webhook signature is invalid");
	}
	if (!eventId) throw new ApiError(400, "Razorpay event ID is required for idempotent processing");

	let body;
	try { body = JSON.parse(rawBody.toString("utf8")); } catch { throw new ApiError(400, "Razorpay webhook body is invalid JSON"); }
	const event = body?.event;
	if (typeof event !== "string") throw new ApiError(400, "Razorpay webhook event is missing");

	const supportedEvents = new Set(["payment.authorized", "payment.failed", "order.paid", "refund.processed"]);
	let request = null;
	let order = null;
	let payment = null;
	let refund = null;
	let payloadOrderId = null;
	if (supportedEvents.has(event)) {
		try {
			const razorpay = getRazorpayClient();
			if (event === "refund.processed") {
				const refundId = body?.payload?.refund?.entity?.id;
				if (!refundId) throw new ApiError(400, "Refund webhook is missing the refund ID");
				refund = await razorpay.refunds.fetch(refundId);
				if (refund.status !== "processed") throw new ApiError(409, "Razorpay has not confirmed the refund");
				payment = await razorpay.payments.fetch(refund.payment_id);
			} else {
				const payloadPaymentId = body?.payload?.payment?.entity?.id;
				payloadOrderId = body?.payload?.order?.entity?.id;
				const paymentId = payloadPaymentId || body?.payload?.order?.entity?.payments?.[0]?.id;
				if (!paymentId && !payloadOrderId) throw new ApiError(400, "Payment webhook is missing payment/order data");
				if (paymentId) payment = await razorpay.payments.fetch(paymentId);
				else {
					order = await razorpay.orders.fetch(payloadOrderId);
					const payments = await razorpay.orders.fetchPayments(payloadOrderId);
					payment = payments?.items?.find((item) => item.status === "captured") || payments?.items?.[0];
				}
			}
			if (payment?.order_id) order = await razorpay.orders.fetch(payment.order_id);
			const orderId = payment?.order_id || payloadOrderId;
			if (orderId) request = await PaymentRequest.findOne({ razorpayOrderId: orderId });
		} catch (error) {
			if (error instanceof ApiError) throw error;
			throw new ApiError(502, "Unable to verify the Razorpay webhook payment");
		}
	}

	const eventCreatedAt = Number(body.created_at) > 0 ? new Date(Number(body.created_at) * 1000) : new Date();
	const result = await processRazorpayWebhookEvent({ eventId, event, payload: body.payload, request, order, payment, refund, eventCreatedAt });
	return res.status(200).json({ success: true, received: true, duplicate: Boolean(result?.duplicateEvent) });
});
