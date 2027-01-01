import { Router } from "express";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./wishlist.service.js";

const router = Router();
router.use(verifyJWT, requireRole("user"));

router.get("/ids", asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.ids(req.user!) });
}));

router.get("/", asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await service.list(req.user!)) });
}));

router.post("/:listingId", asyncHandler(async (req, res) => {
  await service.add(req.user!, String(req.params.listingId));
  res.json({ success: true, message: "Saved to your wishlist" });
}));

router.delete("/:listingId", asyncHandler(async (req, res) => {
  await service.remove(req.user!, String(req.params.listingId));
  res.json({ success: true, message: "Removed from your wishlist" });
}));

export default router;
