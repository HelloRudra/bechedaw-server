import { Router } from "express";
import { z } from "zod";
import { verifyJWT, requireRole } from "../../middleware/auth.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./adminOrders.service.js";

const router = Router();
router.use(verifyJWT, requireRole("admin"));

const empty = (v: unknown) => (v === "" ? undefined : v);
const date = z.preprocess(empty, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD").optional());
const page = z.preprocess(empty, z.coerce.number().int().min(1).default(1));
const limit = z.preprocess(empty, z.coerce.number().int().min(1).max(50).default(10));
const search = z.preprocess(empty, z.string().trim().max(100).optional());

const orderQuery = z.object({
  status: z.preprocess(empty, z.enum(["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"]).optional()),
  paymentStatus: z.preprocess(empty, z.enum(["unpaid", "paid", "failed", "refunded"]).optional()),
  search, from: date, to: date, page, limit,
});
const txQuery = z.object({
  status: z.preprocess(empty, z.enum(["pending", "paid", "failed", "refunded"]).optional()),
  search, page, limit,
});
const refundBody = z.object({ reason: z.string().trim().max(300).optional() });

router.get("/orders", asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await service.listOrders(orderQuery.parse(req.query))) });
}));

router.post("/orders/:id/refund", asyncHandler(async (req, res) => {
  const { reason } = refundBody.parse(req.body);
  await service.refundOrder(req.user!, String(req.params.id), reason);
  res.json({ success: true, message: "Order refunded" });
}));

router.get("/transactions/summary", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await service.transactionSummary() });
}));

router.get("/transactions", asyncHandler(async (req, res) => {
  res.json({ success: true, ...(await service.listTransactions(txQuery.parse(req.query))) });
}));

export default router;
