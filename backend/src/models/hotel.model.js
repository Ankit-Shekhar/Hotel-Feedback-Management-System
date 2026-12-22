import mongoose, { Schema } from "mongoose";

const geoPointSchema = new Schema(
	{
		type: { type: String, enum: ["Point"], required: true, default: "Point" },
		coordinates: {
			type: [Number],
			required: true,
			validate: {
				validator: (coordinates) => Array.isArray(coordinates) && coordinates.length === 2
					&& coordinates[0] >= -180 && coordinates[0] <= 180
					&& coordinates[1] >= -90 && coordinates[1] <= 90,
				message: "Location must contain valid longitude and latitude coordinates"
			}
		}
	},
	{ _id: false }
);

const hotelSchema = new Schema(
	{
		name: {
			type: String,
			required: true,
			trim: true,
			index: true
		},
		managerId: {
			type: Schema.Types.ObjectId,
			ref: "Manager",
			default: null,
			index: true
		},
		staffPasswordHash: {
			type: String,
			select: false,
			default: null
		},
		city: {
			type: String,
			required: true,
			trim: true,
			index: true
		},
		state: {
			type: String,
			required: true,
			trim: true,
			index: true
		},
		address: {
			type: String,
			default: '',
			trim: true
		},
		addressKey: { type: String, default: undefined },
		location: { type: geoPointSchema, default: undefined },
		photos: {
			type: [{ url: { type: String, required: true }, publicId: { type: String, required: true } }],
			default: [],
			validate: { validator: (photos) => photos.length <= 10, message: "A hotel can have at most 10 photos" }
		},
		photoUrl: {
			type: String,
			default: ''
		},
		photoPublicId: {
			type: String,
			default: ''
		},
		ratingsSummary: {
			overall: {
				type: Number,
				default: 0
			},
			food: {
				type: Number,
				default: 0
			},
			service: {
				type: Number,
				default: 0
			},
			ambience: {
				type: Number,
				default: 0
			}
		},
		totalReviews: {
			type: Number,
			default: 0
		}
	},
	{
		timestamps: true,
		autoIndex: false,
	}
);

hotelSchema.index({ location: "2dsphere" });
hotelSchema.index({ addressKey: 1 }, { unique: true, partialFilterExpression: { addressKey: { $type: "string" } } });

hotelSchema.pre("validate", function setAddressKey() {
	const address = String(this.address || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	const city = String(this.city || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	const state = String(this.state || "").trim().normalize("NFKC").replace(/\s+/g, " ").toLocaleLowerCase("en");
	this.addressKey = address ? `${address}|${city}|${state}` : undefined;
});

export const Hotel = mongoose.model("Hotel", hotelSchema);
