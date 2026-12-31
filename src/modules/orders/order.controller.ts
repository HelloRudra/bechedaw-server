import { asyncHandler } from "../../utils/asyncHandler.js";
import * as service from "./order.service.js";
import { createOrderSchema, orderQuerySchema } from "./order.validation.js";

const idOf = (req: { params: Record<string, unknown> }) => String(req.params.id);

export const createOrder = asyncHandler(async (req, res) => {
  const data = await service.createDraft(req.user!, createOrderSchema.parse(req.body));
  res.status(201).json({ success: true, data });
});

export const getMyOrders = asyncHandler(async (req, res) => {
  const result = await service.listMine(req.user!, orderQuerySchema.parse(req.query));
  res.json({ success: true, ...result });
});

export const getSales = asyncHandler(async (req, res) => {
  const result = await service.listSales(req.user!, orderQuerySchema.parse(req.query));
  res.json({ success: true, ...result });
});

export const getOrder = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.getOne(req.user!, idOf(req)) });
});

export const shipOrder = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Order marked as shipped", data: await service.markShipped(req.user!, idOf(req)) });
});

export const deliverOrder = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Order marked as delivered", data: await service.markDelivered(req.user!, idOf(req)) });
});

export const cancelOrder = asyncHandler(async (req, res) => {
  res.json({ success: true, message: "Order cancelled", data: await service.cancel(req.user!, idOf(req)) });
});