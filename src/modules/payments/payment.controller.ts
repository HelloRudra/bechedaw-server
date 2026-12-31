import type { Request, Response } from "express";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { checkoutSchema } from "../orders/order.validation.js";
import * as service from "./payment.service.js";

export const startCheckout = asyncHandler(async (req, res) => {
  const { orderId } = checkoutSchema.parse(req.body);
  res.json({ success: true, data: await service.createCheckout(req.user!, orderId) });
});

export const verifyPayment = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await service.verifyOrderPayment(req.user!, String(req.params.orderId)) });
});

// Stripe sends the buyer's browser here after paying.
// No login is needed: we only trust what Stripe tells the server.
export async function paymentSuccess(req: Request, res: Response) {
  const client = process.env.CLIENT_URL;
  try {
    const { orderId, outcome } = await service.confirmSession(String(req.query.session_id ?? ""));
    const status = outcome === "refunded" ? "refunded" : outcome === "pending" ? "pending" : "success";
    res.redirect(`${client}/checkout/result?status=${status}&order=${orderId}`);
  } catch (error) {
    console.error("Payment confirmation failed:", error);
    res.redirect(`${client}/checkout/result?status=error`);
  }
}

export function paymentCancel(req: Request, res: Response) {
  const order = String(req.query.order ?? "");
  const safe = /^[a-f\d]{24}$/i.test(order) ? `&order=${order}` : "";
  res.redirect(`${process.env.CLIENT_URL}/checkout/result?status=cancelled${safe}`);
}