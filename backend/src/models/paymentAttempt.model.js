import mongoose, { Schema } from "mongoose";

const paymentAttemptSchema = new Schema(
	{
		paymentRequestId: { type: Schema.Types.ObjectId, ref: "PaymentRequest", required: true, index: true },
		razorpayPaymentId: { type: String, required: true, unique: true },
		status: { type: String, required: true, enum: ["AUTHORIZED", "FAILED", "CAPTURED", "REFUNDED", "CANCELLED"] },
		razorpayCreatedAt: { type: Date, required: true },
		failureCode: { type: String, default: null },
		failureDescription: { type: String, default: null },
		refundId: { type: String, default: null }
	},
	{ timestamps: true }
);

paymentAttemptSchema.index({ paymentRequestId: 1, razorpayCreatedAt: 1 });

export const PaymentAttempt = mongoose.model("PaymentAttempt", paymentAttemptSchema);
