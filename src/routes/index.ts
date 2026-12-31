import { Router } from "express";
import { verifyJWT, requireRole, requireApprovedSeller } from "../middleware/auth.js";
import categoryRoutes from "../modules/categories/category.routes.js";
import listingRoutes from "../modules/listings/listing.routes.js";
import orderRoutes from "../modules/orders/order.routes.js";
import paymentRoutes from "../modules/payments/payment.routes.js";

const router = Router();

// Any logged-in user
router.get("/me", verifyJWT, (req, res) => {
  const { id, email, role, sellerStatus } = req.user!;
  res.json({ success: true, data: { id, email, role, sellerStatus } });
});

// Admin only (test route, we will remove it later)
router.get("/admin/ping", verifyJWT, requireRole("admin"), (req, res) => {
  res.json({ success: true, message: "Hello admin" });
});

// Approved sellers only (test route, we will remove it later)
router.get("/seller/ping", verifyJWT, requireApprovedSeller, (req, res) => {
  res.json({ success: true, message: "Hello approved seller" });
});

// Feature modules
router.use("/categories", categoryRoutes);
router.use("/listings", listingRoutes);
router.use("/orders", orderRoutes);
router.use("/payments", paymentRoutes);

export default router;