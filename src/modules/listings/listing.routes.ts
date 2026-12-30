import { Router, RequestHandler } from "express";
import { verifyJWT, requireRole, requireApprovedSeller } from "../../middleware/auth.js";
import {
  searchListings, getFeatured, getListing,
  getMyListings, getMyListing, createListing, updateListing, deleteListing,
  getAdminListings, updateStatus, updateFeatured,
} from "./listing.controller.js";

const router = Router();

const seller = [verifyJWT, requireApprovedSeller];
const admin = [verifyJWT, requireRole("admin")];

// Admins may delete any listing, sellers only (approved) their own
const approvedSellerOrAdmin: RequestHandler = (req, res, next) =>
  req.user?.role === "admin" ? next() : requireApprovedSeller(req, res, next);

// IMPORTANT: fixed paths ("/featured", "/mine", "/admin/all") must come BEFORE "/:id"
router.get("/", searchListings);
router.get("/featured", getFeatured);
router.get("/mine", ...seller, getMyListings);
router.get("/mine/:id", ...seller, getMyListing);
router.get("/admin/all", ...admin, getAdminListings);
router.get("/:id", getListing);

router.post("/", ...seller, createListing);
router.patch("/:id/status", ...admin, updateStatus);
router.patch("/:id/feature", ...admin, updateFeatured);
router.patch("/:id", ...seller, updateListing);
router.delete("/:id", verifyJWT, approvedSellerOrAdmin, deleteListing);

export default router;