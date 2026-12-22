import mongoose, { Schema } from "mongoose";

const hotelDailyCounterSchema = new Schema(
	{
		hotelId: { type: Schema.Types.ObjectId, ref: "Hotel", required: true },
		dateKey: { type: String, required: true },
		lastNumber: { type: Number, required: true, default: 0 }
	},
	{ timestamps: true }
);

hotelDailyCounterSchema.index({ hotelId: 1, dateKey: 1 }, { unique: true });

export const HotelDailyCounter = mongoose.model("HotelDailyCounter", hotelDailyCounterSchema);
