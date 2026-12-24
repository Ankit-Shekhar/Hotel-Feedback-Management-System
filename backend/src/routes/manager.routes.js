import { Router } from "express";
import { addManagerHotelPhotos, deleteManagerHotelPhoto, getManagerDashboard, getManagerHotel, getManagerSession, getManagerTodaySales, loginManager, logoutManager, registerManager, registerManagerHotel, reorderManagerHotelPhotos, replaceManagerHotelPhoto, setHotelStaffPassword, updateManagerHotel } from "../controllers/manager.controller.js";
import { managerAuthMiddleware } from "../middlewares/authManager.middleware.js";
import { upload } from "../middlewares/multer.middleware.js";
import { loginRateLimiter } from "../middlewares/rateLimiter.middleware.js";

const router = Router();

router.post("/register", registerManager);
router.post("/login", loginRateLimiter, loginManager);
router.get("/me", managerAuthMiddleware, getManagerSession);
router.post("/logout", managerAuthMiddleware, logoutManager);
router.post("/hotel", managerAuthMiddleware, upload.array("photos", 10), registerManagerHotel);
router.post("/hotel/photos", managerAuthMiddleware, upload.array("photos", 10), addManagerHotelPhotos);
router.put("/hotel/photos/:photoId", managerAuthMiddleware, upload.single("photo"), replaceManagerHotelPhoto);
router.delete("/hotel/photos/:photoId", managerAuthMiddleware, deleteManagerHotelPhoto);
router.patch("/hotel/photos/order", managerAuthMiddleware, reorderManagerHotelPhotos);
router.get("/hotel", managerAuthMiddleware, getManagerHotel);
router.patch("/hotel", managerAuthMiddleware, updateManagerHotel);
router.get("/dashboard", managerAuthMiddleware, getManagerDashboard);
router.get("/sales/today", managerAuthMiddleware, getManagerTodaySales);
router.put("/staff-password", managerAuthMiddleware, setHotelStaffPassword);

export default router;
