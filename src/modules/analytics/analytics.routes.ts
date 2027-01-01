import { Router } from "express";
import { verifyJWT, requireRole, requireApprovedSeller } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./analytics.service.js";

const router = Router();

router.get("/user", verifyJWT, requireRole("user", "seller"), asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.userStats(req.user!) });
}));

router.get("/seller", verifyJWT, requireApprovedSeller, asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.sellerStats(req.user!) });
}));

router.get("/admin", verifyJWT, requireRole("admin"), asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await service.adminStats() });
}));

export default router;
