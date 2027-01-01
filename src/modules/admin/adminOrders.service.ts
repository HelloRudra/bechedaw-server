import { ObjectId, type Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { getStripe } from "../../config/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { asUpdate } from "../../utils/mongoUpdate.js";
import { notify } from "../notifications/notification.service.js";

const col = (name: string) => getDb().collection(name);

type OrderFilters = { status?: string; paymentStatus?: string; search?: string; from?: string; to?: string; page: number; limit: number };
type TxFilters = { status?: string; search?: string; page: number; limit: number };

const HEX24 = /^[a-f\d]{24}$/i;
const SHORT = /^#?([a-f\d]{8})$/i;

// The last 8 characters of an id are what the dashboards show as "#ABCD1234"
function shortIdMatch(field: string, search: string): Document[] {
  const m = search.match(SHORT);
  return m ? [{ $expr: { $regexMatch: { input: { $toString: field }, regex: `${m[1]}$`, options: "i" } } }] : [];
}

function textMatch(search: string, paths: string[], extra: Document[] = []): Document {
  const rx = new RegExp(escapeRegex(search), "i");
  return { $or: [...paths.map((p) => ({ [p]: rx })), ...extra] };
}

const lookupUser = (localField: string, as: string): Document[] => [
  { $lookup: { from: "users", localField, foreignField: "_id", as } },
  { $unwind: { path: `$${as}`, preserveNullAndEmptyArrays: true } },
];

function finish(pipeline: Document[], project: Document, page: number, limit: number) {
  pipeline.push({
    $facet: {
      data: [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: (page - 1) * limit }, { $limit: limit }, { $project: project }],
      total: [{ $count: "n" }],
    },
  });
  return pipeline;
}

async function runFacet(collection: string, pipeline: Document[], page: number, limit: number) {
  const [result] = await col(collection).aggregate(pipeline).toArray();
  const total = (result?.total?.[0]?.n as number) ?? 0;
  return {
    data: result?.data ?? [],
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

// ---------- orders ----------
export async function listOrders(q: OrderFilters) {
  const base: Document = {};
  if (q.status) base.status = q.status;
  if (q.paymentStatus) base.paymentStatus = q.paymentStatus;
  if (q.from || q.to) {
    base.createdAt = {
      ...(q.from && { $gte: new Date(`${q.from}T00:00:00.000Z`) }),
      ...(q.to && { $lte: new Date(`${q.to}T23:59:59.999Z`) }),
    };
  }

  const search = q.search?.trim();
  if (search && HEX24.test(search)) base._id = new ObjectId(search);

  const pipeline: Document[] = [{ $match: base }, ...lookupUser("buyerId", "buyer"), ...lookupUser("sellerId", "seller")];
  if (search && !HEX24.test(search)) {
    pipeline.push({
      $match: textMatch(search, ["buyer.name", "buyer.email", "seller.name", "seller.email", "listing.title"], shortIdMatch("$_id", search)),
    });
  }

  finish(pipeline, {
    listing: 1, amount: 1, status: 1, paymentStatus: 1, createdAt: 1,
    "buyer._id": 1, "buyer.name": 1, "buyer.email": 1, "seller._id": 1, "seller.name": 1,
  }, q.page, q.limit);

  return runFacet("orders", pipeline, q.page, q.limit);
}

export async function refundOrder(admin: { _id: ObjectId }, id: string, reason?: string) {
  const _id = toObjectId(id, "order id");
  const order = await col("orders").findOne({ _id });
  if (!order) throw new ApiError(404, "Order not found");
  if (order.paymentStatus !== "paid") throw new ApiError(409, "Only paid orders can be refunded");

  const payment = await col("payments").findOne({ orderId: _id, status: "paid" });
  if (!payment) throw new ApiError(409, "No paid payment was found for this order");

  // Stripe first: if it fails, nothing changes in our database
  if (payment.paymentIntentId) {
    try {
      await getStripe().refunds.create({ payment_intent: payment.paymentIntentId });
    } catch (error) {
      console.error("Refund failed:", (error as Error).message);
      throw new ApiError(502, "Stripe could not refund this payment. Check the Stripe dashboard.");
    }
  }

  const now = new Date();
  const claimed = await col("orders").findOneAndUpdate(
    { _id, paymentStatus: "paid" },
    asUpdate({
      $set: { status: "refunded", paymentStatus: "refunded", refundedAt: now, refundedBy: admin._id, updatedAt: now },
      $push: { timeline: { status: "refunded", at: now, note: reason || "Refunded by an admin" } },
    }),
    { returnDocument: "before" }
  );
  if (!claimed) return; // another admin finished it first

  await col("payments").updateOne(
    { _id: payment._id },
    { $set: { status: "refunded", refundedAt: now, refundReason: reason || "Refunded by an admin", updatedAt: now } }
  );

  // If the item never reached the buyer, put it back on sale
  if (claimed.status === "confirmed" || claimed.status === "shipped") {
    await col("listings").updateOne(
      { _id: order.listingId, status: "sold" },
      { $set: { status: "approved", updatedAt: now }, $unset: { soldAt: "" } }
    );
  }

  const title = order.listing?.title ?? "your order";
  await notify(order.buyerId, "payment_refunded", `Your payment for "${title}" was refunded.${reason ? ` Reason: ${reason}` : ""}`, `/orders/${_id}`);
  await notify(order.sellerId, "order_refunded", `The order for "${title}" was refunded by an admin.`, "/dashboard/seller/sales");
}

// ---------- transactions ----------
export async function listTransactions(q: TxFilters) {
  const base: Document = {};
  if (q.status) base.status = q.status;

  const search = q.search?.trim();
  const pipeline: Document[] = [
    { $match: base },
    { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order" } },
    { $unwind: { path: "$order", preserveNullAndEmptyArrays: true } },
    ...lookupUser("buyerId", "buyer"),
    ...lookupUser("order.sellerId", "seller"),
  ];

  if (search) {
    const extra = [...shortIdMatch("$orderId", search), ...(HEX24.test(search) ? [{ orderId: new ObjectId(search) }] : [])];
    pipeline.push({ $match: textMatch(search, ["transactionId", "buyer.name", "buyer.email", "seller.name", "seller.email"], extra) });
  }

  finish(pipeline, {
    transactionId: 1, orderId: 1, amount: 1, method: 1, status: 1, createdAt: 1, paidAt: 1,
    itemTitle: "$order.listing.title",
    "buyer.name": 1, "buyer.email": 1, "seller.name": 1,
  }, q.page, q.limit);

  return runFacet("payments", pipeline, q.page, q.limit);
}

export async function transactionSummary() {
  const rows = await col("payments")
    .aggregate([{ $group: { _id: "$status", total: { $sum: "$amount" }, count: { $sum: 1 } } }])
    .toArray();
  const by = Object.fromEntries(rows.map((r) => [String(r._id), r]));
  return {
    revenue: (by.paid?.total as number) ?? 0,
    paidCount: (by.paid?.count as number) ?? 0,
    refunded: (by.refunded?.total as number) ?? 0,
    refundedCount: (by.refunded?.count as number) ?? 0,
    pendingCount: (by.pending?.count as number) ?? 0,
    failedCount: (by.failed?.count as number) ?? 0,
  };
}
