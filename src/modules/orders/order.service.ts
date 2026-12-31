import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { MAX_ONLINE_PRICE } from "../../config/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { asUpdate } from "../../utils/mongoUpdate.js";
import type { AuthUser } from "../../types/express.js";
import { notify } from "../notifications/notification.service.js";
import { expireOpenSessions } from "../payments/payment.service.js";
import type { CreateOrderInput, OrderQuery } from "./order.validation.js";

const orders = () => getDb().collection("orders");

// ---------- create ----------
export async function createDraft(user: AuthUser, input: CreateOrderInput) {
  if (user.role === "admin") throw new ApiError(403, "Admin accounts cannot place orders");

  const listing = await getDb()
    .collection("listings")
    .findOne({ _id: toObjectId(input.listingId, "listing id"), status: "approved", isDeleted: { $ne: true } });
  if (!listing) throw new ApiError(404, "This listing is no longer available");
  if (listing.sellerId.equals(user._id)) throw new ApiError(400, "You cannot buy your own listing");
  if (listing.price > MAX_ONLINE_PRICE) throw new ApiError(400, "This price is too high for online payment");

  const now = new Date();
  const snapshot = { title: listing.title, image: listing.images?.[0] ?? "", price: listing.price };

  // Reuse the unpaid order if the buyer already started this purchase
  const existing = await orders().findOne({
    buyerId: user._id,
    listingId: listing._id,
    status: "pending",
    paymentStatus: "unpaid",
  });
  if (existing) {
    return orders().findOneAndUpdate(
      { _id: existing._id },
      { $set: { amount: listing.price, shippingAddress: input.shippingAddress, listing: snapshot, updatedAt: now } },
      { returnDocument: "after" }
    );
  }

  const doc = {
    buyerId: user._id,
    sellerId: listing.sellerId,
    listingId: listing._id,
    listing: snapshot, // a copy, so the order stays readable even if the listing changes or is deleted
    amount: listing.price, // taken from the database
    status: "pending",
    paymentStatus: "unpaid",
    shippingAddress: input.shippingAddress,
    timeline: [{ status: "pending", at: now, note: "Order placed" }],
    createdAt: now,
    updatedAt: now,
  };
  const result = await orders().insertOne(doc);
  return { _id: result.insertedId, ...doc };
}

// ---------- read ----------
async function paginate(match: Document, q: OrderQuery) {
  const [data, total] = await Promise.all([
    orders()
      .find(match)
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .toArray(),
    orders().countDocuments(match),
  ]);
  return {
    data,
    pagination: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  };
}

export function listMine(user: AuthUser, q: OrderQuery) {
  const match: Document = { buyerId: user._id };
  if (q.status) match.status = q.status;
  return paginate(match, q);
}

export function listSales(user: AuthUser, q: OrderQuery) {
  // Sellers only see orders that were actually paid
  const match: Document = { sellerId: user._id, paymentStatus: { $in: ["paid", "refunded"] } };
  if (q.status) match.status = q.status;
  return paginate(match, q);
}

export async function getOne(user: AuthUser, id: string) {
  const order = await orders().findOne({ _id: toObjectId(id, "order id") });
  const allowed =
    order && (user.role === "admin" || order.buyerId.equals(user._id) || order.sellerId.equals(user._id));
  if (!order || !allowed) throw new ApiError(404, "Order not found"); // same message: we do not reveal other people's orders

  const users = getDb().collection("users");
  const [seller, buyer, payment] = await Promise.all([
    users.findOne({ _id: order.sellerId }, { projection: { name: 1, image: 1, businessName: 1 } }),
    users.findOne({ _id: order.buyerId }, { projection: { name: 1 } }),
    getDb().collection("payments").find({ orderId: order._id }).sort({ createdAt: -1 }).limit(1).next(),
  ]);

  return {
    ...order,
    seller,
    buyer,
    payment: payment
      ? {
          transactionId: payment.transactionId,
          status: payment.status,
          method: payment.method,
          amount: payment.amount,
          paidAt: payment.paidAt,
        }
      : null,
  };
}

// ---------- status changes ----------
export async function markShipped(user: AuthUser, id: string) {
  const now = new Date();
  const updated = await orders().findOneAndUpdate(
    { _id: toObjectId(id, "order id"), sellerId: user._id, status: "confirmed", paymentStatus: "paid" },
    asUpdate({
      $set: { status: "shipped", shippedAt: now, updatedAt: now },
      $push: { timeline: { status: "shipped", at: now, note: "The seller shipped your item" } },
    }),
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "This order cannot be marked as shipped");

  await notify(
    updated.buyerId,
    "order_shipped",
    `Your order "${updated.listing?.title}" has been shipped.`,
    `/orders/${updated._id}`
  );
  return updated;
}

export async function markDelivered(user: AuthUser, id: string) {
  const now = new Date();
  const updated = await orders().findOneAndUpdate(
    { _id: toObjectId(id, "order id"), buyerId: user._id, status: "shipped" },
    asUpdate({
      $set: { status: "delivered", deliveredAt: now, updatedAt: now },
      $push: { timeline: { status: "delivered", at: now, note: "The buyer received the item" } },
    }),
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "This order cannot be marked as delivered yet");

  await notify(
    updated.sellerId,
    "order_delivered",
    `The buyer received "${updated.listing?.title}".`,
    "/dashboard/seller/sales"
  );
  return updated;
}

export async function cancel(user: AuthUser, id: string) {
  const _id = toObjectId(id, "order id");
  const order = await orders().findOne({ _id, buyerId: user._id });
  if (!order) throw new ApiError(404, "Order not found");

  await expireOpenSessions(_id); // also completes a payment that already went through

  const now = new Date();
  const updated = await orders().findOneAndUpdate(
    { _id, buyerId: user._id, status: "pending", paymentStatus: "unpaid" },
    asUpdate({
      $set: { status: "cancelled", cancelledAt: now, updatedAt: now },
      $push: { timeline: { status: "cancelled", at: now, note: "Cancelled by the buyer" } },
    }),
    { returnDocument: "after" }
  );
  if (!updated) throw new ApiError(409, "This order can no longer be cancelled");
  return updated;
}
