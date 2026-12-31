import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./seller.service.js";
import { applySchema } from "./seller.validation.js";

const router = Router();

router.post(
  "/",
  verifyJWT,
  requireRole("user"),
  asyncHandler(async (req, res) => {
    const data = await service.apply(req.user!, applySchema.parse(req.body));
    res.status(201).json({ success: true, message: "Application submitted", data });
  })
);

router.get(
  "/mine",
  verifyJWT,
  requireRole("user", "seller"),
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await service.latestMine(req.user!) });
  })
);

export default router;
