import { z } from "zod";

const empty = (v: unknown) => (v === "" ? undefined : v);
const objectId = (label: string) => z.string().regex(/^[a-f\d]{24}$/i, `Invalid ${label}`);

export const shippingSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(80, "Name is too long"),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,16}$/, "Enter a valid phone number"),
  address: z.string().trim().min(5, "Enter your full address").max(200, "Address is too long"),
  city: z.string().trim().min(2, "Enter your city").max(60, "City name is too long"),
  postalCode: z.string().trim().max(10, "Postal code is too long").default(""),
});

export const createOrderSchema = z.object({
  listingId: objectId("listing id"),
  shippingAddress: shippingSchema,
});

export const checkoutSchema = z.object({ orderId: objectId("order id") });

export const orderQuerySchema = z.object({
  status: z.preprocess(
    empty,
    z.enum(["pending", "confirmed", "shipped", "delivered", "cancelled", "refunded"]).optional()
  ),
  page: z.preprocess(empty, z.coerce.number().int().min(1).default(1)),
  limit: z.preprocess(empty, z.coerce.number().int().min(1).max(50).default(10)),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderQuery = z.infer<typeof orderQuerySchema>;