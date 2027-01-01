import { Router } from "express";
import { verifyJWT } from "../middleware/auth.js";
import categoryRoutes from "../modules/categories/category.routes.js";
import listingRoutes from "../modules/listings/listing.routes.js";
import orderRoutes from "../modules/orders/order.routes.js";
import paymentRoutes from "../modules/payments/payment.routes.js";
import sellerRoutes from "../modules/sellers/seller.routes.js";
import adminRoutes from "../modules/admin/admin.routes.js";
import adminOrdersRoutes from "../modules/admin/adminOrders.routes.js";
import reviewRoutes from "../modules/reviews/review.routes.js";
import analyticsRoutes from "../modules/analytics/analytics.routes.js";
import wishlistRoutes from "../modules/wishlist/wishlist.routes.js";
import notificationRoutes from "../modules/notifications/notification.routes.js";
import aiRoutes from "../modules/ai/ai.routes.js";

const router = Router();

// Any logged-in user: who am I (as the database sees me)
router.get("/me", verifyJWT, (req, res) => {
  const { id, email, role, sellerStatus } = req.user!;
  res.json({ success: true, data: { id, email, role, sellerStatus } });
});

router.use("/categories", categoryRoutes);
router.use("/listings", listingRoutes);
router.use("/orders", orderRoutes);
router.use("/payments", paymentRoutes);
router.use("/seller-applications", sellerRoutes);
router.use("/admin", adminRoutes);
router.use("/admin", adminOrdersRoutes);
router.use("/reviews", reviewRoutes);
router.use("/analytics", analyticsRoutes);
router.use("/wishlist", wishlistRoutes);
router.use("/notifications", notificationRoutes);
router.use("/ai", aiRoutes);

export default router;
