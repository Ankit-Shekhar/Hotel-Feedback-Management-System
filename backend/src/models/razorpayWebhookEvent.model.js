import mongoose, { Schema } from "mongoose";

const razorpayWebhookEventSchema = new Schema(
	{
		eventId: { type: String, required: true, unique: true },
		event: { type: String, required: true },
		processedAt: { type: Date, default: null },
		paymentRequestId: { type: Schema.Types.ObjectId, ref: "PaymentRequest", default: null }
	},
	{ timestamps: true }
);

export const RazorpayWebhookEvent = mongoose.model("RazorpayWebhookEvent", razorpayWebhookEventSchema);
