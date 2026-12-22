import mongoose, { Schema } from "mongoose";
import bcrypt from "bcrypt";

const managerSchema = new Schema(
	{
		username: {
			type: String,
			required: true,
			unique: true,
			trim: true,
			index: true
		},
		password: {
			type: String,
			required: true,
			select: false
		},
		hotelId: {
			type: Schema.Types.ObjectId,
			ref: "Hotel",
			default: null,
			index: true
		}
	},
	{ timestamps: true }
);

managerSchema.pre("save", async function () {
	if (!this.isModified("password")) return;
	this.password = await bcrypt.hash(this.password, 12);
});

managerSchema.methods.isPasswordCorrect = function (password) {
	return bcrypt.compare(password, this.password);
};

export const Manager = mongoose.model("Manager", managerSchema);
