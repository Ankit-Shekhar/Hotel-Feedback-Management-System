import Razorpay from "razorpay";
import { ApiError } from "./ApiErrors.js";

let razorpayClient;

export const getRazorpayClient = () => {
	const keyId = process.env.RAZORPAY_API_KEY_TEST_ONLY_MODE;
	const keySecret = process.env.RAZORPAY_API_SECRET_TEST_ONLY_MODE;
	if (!keyId?.startsWith("rzp_test_") || !keySecret) {
		throw new ApiError(500, "Razorpay test-mode API credentials are not configured correctly");
	}
	if (!razorpayClient) razorpayClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
	return razorpayClient;
};

export const getRazorpayTestKeyId = () => {
	const keyId = process.env.RAZORPAY_API_KEY_TEST_ONLY_MODE;
	if (!keyId?.startsWith("rzp_test_")) {
		throw new ApiError(500, "A Razorpay test-mode key ID is required");
	}
	return keyId;
};

export const getRazorpayWebhookSecret = () => {
	const secret = process.env.RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE;
	if (!secret) throw new ApiError(500, "RAZORPAY_WEBHOOK_SECRET_TEST_ONLY_MODE is not configured");
	return secret;
};

export const parseInrAmountToPaise = (value) => {
	if (typeof value !== "string" && typeof value !== "number") {
		throw new ApiError(400, "Enter a valid amount in INR");
	}
	const input = String(value).trim();
	if (!/^\d+(?:\.\d{1,2})?$/.test(input)) {
		throw new ApiError(400, "Amount must be INR with no more than two decimal places");
	}
	const [rupeesPart, paisePart = ""] = input.split(".");
	const paise = Number(rupeesPart) * 100 + Number(paisePart.padEnd(2, "0"));
	if (!Number.isSafeInteger(paise) || paise <= 0 || paise > 100_000_000) {
		throw new ApiError(400, "Amount must be greater than 0 and within the supported limit");
	}
	return paise;
};

export const getIstDateKey = (date = new Date()) => {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: "Asia/Kolkata",
		year: "numeric",
		month: "2-digit",
		day: "2-digit"
	}).formatToParts(date);
	const values = Object.fromEntries(parts.map(({ type, value: partValue }) => [type, partValue]));
	return `${values.year}-${values.month}-${values.day}`;
};

export const PAYMENT_REQUEST_TTL_MS = 5 * 60 * 1000;
