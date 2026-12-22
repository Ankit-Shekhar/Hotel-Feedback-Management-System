import { Router } from "express";
import { getStaffSession, loginStaff, logoutStaff } from "../controllers/staff.controller.js";
import { staffAuthMiddleware } from "../middlewares/authStaff.middleware.js";
import { loginRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();
router.post("/login", loginRateLimiter, loginStaff);
router.get("/me", staffAuthMiddleware, getStaffSession);
router.post("/logout", staffAuthMiddleware, logoutStaff);

export default router;
