import { Router } from "express";
import { getManagerDashboard, getManagerHotel, getManagerSession, loginManager, logoutManager, registerManager, registerManagerHotel, replaceManagerHotelPhotos, setHotelStaffPassword, updateManagerHotel } from "../controllers/manager.controller.js";
import { managerAuthMiddleware } from "../middlewares/authManager.middleware.js";
import { upload } from "../middlewares/multer.middleware.js";
import { loginRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

router.post("/register", registerManager);
router.post("/login", loginRateLimiter, loginManager);
router.get("/me", managerAuthMiddleware, getManagerSession);
router.post("/logout", managerAuthMiddleware, logoutManager);
router.post("/hotel", managerAuthMiddleware, upload.array("photos", 10), registerManagerHotel);
router.put("/hotel/photos", managerAuthMiddleware, upload.array("photos", 10), replaceManagerHotelPhotos);
router.get("/hotel", managerAuthMiddleware, getManagerHotel);
router.patch("/hotel", managerAuthMiddleware, updateManagerHotel);
router.get("/dashboard", managerAuthMiddleware, getManagerDashboard);
router.put("/staff-password", managerAuthMiddleware, setHotelStaffPassword);

export default router;
