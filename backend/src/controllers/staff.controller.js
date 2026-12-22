import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { asyncHandler } from "../utils/asyncHandler.js";
import { ApiError } from "../utils/ApiErrors.js";
import { ApiResponse } from "../utils/ApiResponse.js";
import { Hotel } from "../models/hotel.model.js";

const setStaffCookie = (res, token) => res.cookie("staffToken", token, {
	httpOnly: true,
	secure: process.env.NODE_ENV === "production",
	sameSite: "lax",
	maxAge: 12 * 60 * 60 * 1000
});

export const loginStaff = asyncHandler(async (req, res) => {
	if (!process.env.STAFF_TOKEN_SECRET) throw new ApiError(500, "STAFF_TOKEN_SECRET is not configured");
	const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
	const hotelId = typeof req.body?.hotelId === "string" ? req.body.hotelId.trim() : "";
	const password = req.body?.password;
	if (!name || !hotelId || typeof password !== "string" || !password) {
		throw new ApiError(400, "Staff name, hotel ID, and shared password are required");
	}

	const hotel = await Hotel.findById(hotelId).select("+staffPasswordHash name city state");
	if (!hotel || !hotel.staffPasswordHash || !(await bcrypt.compare(password, hotel.staffPasswordHash))) {
		throw new ApiError(401, "Invalid hotel ID or staff password");
	}

	const token = jwt.sign({ name, hotelId: hotel._id }, process.env.STAFF_TOKEN_SECRET, {
		expiresIn: process.env.STAFF_TOKEN_EXPIRY || "12h"
	});
	return setStaffCookie(res, token).status(200).json(new ApiResponse(200, "Staff login successful", {
		token,
		staff: { name, hotel: { _id: hotel._id, name: hotel.name, city: hotel.city, state: hotel.state } }
	}));
});

export const getStaffSession = asyncHandler(async (req, res) => {
	return res.status(200).json(new ApiResponse(200, "Staff session retrieved", { staff: req.staff }));
});

export const logoutStaff = asyncHandler(async (req, res) => {
	return res.status(200).clearCookie("staffToken", {
		httpOnly: true,
		secure: process.env.NODE_ENV === "production",
		sameSite: "lax"
	}).json(new ApiResponse(200, "Staff logged out", null));
});
