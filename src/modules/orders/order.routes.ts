import { Router } from "express";
import { verifyJWT, requireRole, requireApprovedSeller } from "../../middleware/auth.js";
import {
  createOrder, getMyOrders, getSales, getOrder, shipOrder, deliverOrder, cancelOrder,
} from "./order.controller.js";

const router = Router();
const buyer = [verifyJWT, requireRole("user", "seller")];

// Fixed paths ("/mine", "/sales") must come BEFORE "/:id"
router.post("/", ...buyer, createOrder);
router.get("/mine", ...buyer, getMyOrders);
router.get("/sales", verifyJWT, requireApprovedSeller, getSales);
router.get("/:id", verifyJWT, getOrder);
router.patch("/:id/ship", verifyJWT, requireApprovedSeller, shipOrder);
router.patch("/:id/deliver", ...buyer, deliverOrder);
router.patch("/:id/cancel", ...buyer, cancelOrder);

export default router;