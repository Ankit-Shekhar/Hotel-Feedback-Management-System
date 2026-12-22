import jwt from "jsonwebtoken";
import { Hotel } from "../models/hotel.model.js";
import { ApiError } from "../utils/ApiErrors.js";

export const staffAuthMiddleware = async (req, res, next) => {
	try {
		if (!process.env.STAFF_TOKEN_SECRET) throw new ApiError(500, "STAFF_TOKEN_SECRET is not configured");
		const token = req.cookies?.staffToken || req.header("Authorization")?.replace(/^Bearer\s+/i, "");
		if (!token) throw new ApiError(401, "Staff access token is missing");
		const decoded = jwt.verify(token, process.env.STAFF_TOKEN_SECRET);
		const hotel = await Hotel.findById(decoded?.hotelId).select("name city state");
		if (!hotel) throw new ApiError(401, "Hotel staff session is no longer valid");
		req.staff = { name: decoded.name, hotel };
		next();
	} catch (error) {
		next(error instanceof ApiError ? error : new ApiError(401, error?.message || "Staff token verification failed"));
	}
};
