import jwt from "jsonwebtoken";
import { Manager } from "../models/manager.model.js";
import { ApiError } from "../utils/ApiErrors.js";

export const managerAuthMiddleware = async (req, res, next) => {
	try {
		if (!process.env.MANAGER_TOKEN_SECRET) {
			throw new ApiError(500, "MANAGER_TOKEN_SECRET is not configured");
		}

		const token = req.cookies?.managerToken || req.header("Authorization")?.replace(/^Bearer\s+/i, "");
		if (!token) throw new ApiError(401, "Manager access token is missing");

		const decoded = jwt.verify(token, process.env.MANAGER_TOKEN_SECRET);
		const manager = await Manager.findById(decoded?._id).select("-password");
		if (!manager) throw new ApiError(401, "Invalid manager access token");

		req.manager = manager;
		next();
	} catch (error) {
		next(error instanceof ApiError ? error : new ApiError(401, error?.message || "Manager token verification failed"));
	}
};
