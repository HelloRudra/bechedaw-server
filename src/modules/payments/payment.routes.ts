import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { startCheckout, verifyPayment, paymentSuccess, paymentCancel } from "./payment.controller.js";

const router = Router();

router.post("/checkout", verifyJWT, requireRole("user", "seller"), startCheckout);
router.post("/verify/:orderId", verifyJWT, requireRole("user", "seller"), verifyPayment);
router.get("/success", paymentSuccess);
router.get("/cancel", paymentCancel);

export default router;