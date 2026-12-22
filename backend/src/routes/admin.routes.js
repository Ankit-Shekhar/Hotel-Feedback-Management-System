import { Router } from "express";
import { deleteHotel, getDashboardStats, getHotelAnalytics, loginAdmin } from "../controllers/admin.controller.js";
import { authMiddleware } from "../middlewares/authAdmin.middleware.js";
import { loginRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

// Public: admin login
router.route("/login").post(loginRateLimiter, loginAdmin);

// Protected (Admin): dashboard aggregate stats
router.route("/dashboard").get(authMiddleware, getDashboardStats);

// Protected (Admin): analytics for a specific hotel
router.route("/analytics/:hotelId").get(authMiddleware, getHotelAnalytics);
router.route("/hotels/:hotelId").delete(authMiddleware, deleteHotel);

export default router;
