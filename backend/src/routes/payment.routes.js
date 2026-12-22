import { Router } from "express";
import {
	createStaffPaymentRequest,
	getPaymentRequestStatus,
	getPublicPaymentRequest,
	regenerateStaffPaymentRequest,
	handleRazorpayWebhook,
	verifyCheckoutPayment
} from "../controllers/payment.controller.js";
import { staffAuthMiddleware } from "../middlewares/authStaff.middleware.js";

const router = Router();

router.post("/webhook", handleRazorpayWebhook);
router.post("/staff/requests", staffAuthMiddleware, createStaffPaymentRequest);
router.post("/staff/requests/:requestId/regenerate", staffAuthMiddleware, regenerateStaffPaymentRequest);
router.get("/requests/:requestId", getPublicPaymentRequest);
router.get("/requests/:requestId/status", getPaymentRequestStatus);
router.post("/requests/:requestId/verify", verifyCheckoutPayment);

export default router;
