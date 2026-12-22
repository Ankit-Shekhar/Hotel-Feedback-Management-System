import mongoose, { Schema } from "mongoose";

const paymentRequestSchema = new Schema(
	{
		hotelId: { type: Schema.Types.ObjectId, ref: "Hotel", required: true, index: true },
		staffName: { type: String, required: true, trim: true },
		amountPaise: { type: Number, required: true, min: 1 },
		currency: { type: String, required: true, enum: ["INR"], default: "INR" },
		status: {
			type: String,
			required: true,
			enum: ["CREATING", "OPEN", "PAYMENT_PENDING", "PAID", "EXPIRED", "CANCELLED", "REFUNDED"],
			default: "CREATING",
			index: true
		},
		requestKey: { type: String, required: true },
		razorpayOrderId: { type: String, default: null },
		successfulPaymentId: { type: String, default: null },
		expiresAt: { type: Date, required: true, index: true },
		lastReconciledAt: { type: Date, default: null },
		customerNumber: { type: Number, default: null },
		customerNumberDateKey: { type: String, default: null },
		feedbackId: { type: Schema.Types.ObjectId, ref: "Feedback", default: null },
		refundId: { type: String, default: null },
		refundStatus: { type: String, default: null }
	},
	{ timestamps: true }
);

paymentRequestSchema.index({ hotelId: 1, requestKey: 1 }, { unique: true });
paymentRequestSchema.index({ razorpayOrderId: 1 }, { unique: true, sparse: true });
paymentRequestSchema.index(
	{ hotelId: 1, customerNumberDateKey: 1, customerNumber: 1 },
	{ unique: true, partialFilterExpression: { customerNumber: { $type: "number" } } }
);

export const PaymentRequest = mongoose.model("PaymentRequest", paymentRequestSchema);
