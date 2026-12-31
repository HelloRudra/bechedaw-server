import Stripe from "stripe";
import { ApiError } from "../utils/ApiError.js";

let client: Stripe | null = null;

export function getStripe(): Stripe {
  if (!client) {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new ApiError(500, "Payments are not configured");
    client = new Stripe(key);
  }
  return client;
}

export const currency = () => (process.env.STRIPE_CURRENCY ?? "bdt").toLowerCase();

// Prices in your database are in BDT. Stripe wants the smallest unit (paisa / cents).
// If your account cannot charge BDT, set STRIPE_CURRENCY=usd and BDT_PER_USD=120.
export function toMinorUnits(amountBdt: number): number {
  if (currency() === "bdt") return Math.round(amountBdt * 100);
  const bdtPerUnit = Number(process.env.BDT_PER_USD ?? 120);
  return Math.round((amountBdt / bdtPerUnit) * 100);
}

// Stripe allows at most 8 digits in the smallest unit
export const MAX_ONLINE_PRICE = 999999;