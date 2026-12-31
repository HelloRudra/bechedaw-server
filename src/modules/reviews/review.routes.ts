import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./review.service.js";
import { createReviewSchema, reviewQuerySchema } from "./review.validation.js";

const router = Router();
const buyer = [verifyJWT, requireRole("user", "seller")];
const admin = [verifyJWT, requireRole("admin")];

// Public
router.get("/testimonials", asyncHandler(async (req, res) => {
  const limit = Math.min(Number(req.query.limit) || 3, 9);
  res.json({ success: true, data: await service.testimonials(limit) });
}));

router.get("/seller/:id", asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.sellerSummary(String(req.params.id)) });
}));

// Buyer
router.get("/mine", ...buyer, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await service.listMine(req.user!, reviewQuerySchema.parse(req.query))) });
}));

router.get("/order/:orderId", ...buyer, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.forOrder(req.user!, String(req.params.orderId)) });
}));

router.post("/", ...buyer, asyncHandler(async (req, res) => {
  const data = await service.create(req.user!, createReviewSchema.parse(req.body));
  res.status(201).json({ success: true, message: "Thank you for your review", data });
}));

// Admin
router.get("/admin/all", ...admin, asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await service.listAdmin(reviewQuerySchema.parse(req.query))) });
}));

router.delete("/:id", ...admin, asyncHandler(async (req, res) => {
  await service.remove(String(req.params.id));
  res.json({ success: true, message: "Review removed" });
}));

export default router;
