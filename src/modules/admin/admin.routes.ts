import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as admin from "./admin.service.js";
import * as sellers from "../sellers/seller.service.js";
import { userQuerySchema, banSchema } from "./admin.validation.js";
import { appQuerySchema, reviewSchema } from "../sellers/seller.validation.js";

const router = Router();

// Every route in this file is admin only
router.use(verifyJWT, requireRole("admin"));

const idOf = (req: { params: Record<string, unknown> }) => String(req.params.id);

router.get("/users", asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await admin.listUsers(userQuerySchema.parse(req.query))) });
}));

router.get("/users/:id", asyncHandler(async (req, res) => {
  res.json({ success: true, data: await admin.userDetail(idOf(req)) });
}));

router.patch("/users/:id/ban", asyncHandler(async (req, res) => {
  const { isBanned } = banSchema.parse(req.body);
  await admin.setBanned(idOf(req), isBanned);
  res.json({ success: true, message: isBanned ? "User banned" : "User unbanned" });
}));

router.patch("/users/:id/promote", asyncHandler(async (req, res) => {
  await admin.promote(idOf(req));
  res.json({ success: true, message: "User promoted to seller" });
}));

router.patch("/users/:id/seller-status", asyncHandler(async (req, res) => {
  const { status, reason } = reviewSchema.parse(req.body);
  await admin.setSellerStatus(idOf(req), status, reason);
  res.json({ success: true, message: `Seller ${status === "approved" ? "approved" : "suspended"}` });
}));

router.get("/applications", asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await sellers.list(appQuerySchema.parse(req.query))) });
}));

router.patch("/applications/:id/review", asyncHandler(async (req, res) => {
  const { status, reason } = reviewSchema.parse(req.body);
  await sellers.review(req.user!, idOf(req), status, reason);
  res.json({ success: true, message: `Application ${status}` });
}));

export default router;
