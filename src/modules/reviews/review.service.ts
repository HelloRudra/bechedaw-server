import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import type { AuthUser } from "../../types/express.js";
import { notify } from "../notifications/notification.service.js";
import type { CreateReviewInput, ReviewQuery } from "./review.validation.js";

const reviews = () => getDb().collection("reviews");
const visible = { isRemoved: { $ne: true } };

export async function create(user: AuthUser, input: CreateReviewInput) {
  const order = await getDb()
    .collection("orders")
    .findOne({ _id: toObjectId(input.orderId, "order id"), buyerId: user._id });
  if (!order) throw new ApiError(404, "Order not found");
  if (order.status !== "delivered") throw new ApiError(409, "You can only review an order after it is delivered");

  const duplicateMessage = async () => {
    const existing = await reviews().findOne({ orderId: order._id });
    return existing?.isRemoved
      ? "Your review for this order was removed by an admin"
      : "You already reviewed this order";
  };
  if (await reviews().findOne({ orderId: order._id })) throw new ApiError(409, await duplicateMessage());

  const doc = {
    orderId: order._id,
    reviewerId: user._id,
    sellerId: order.sellerId,
    listingId: order.listingId,
    listing: { title: order.listing?.title ?? "", image: order.listing?.image ?? "" },
    rating: input.rating,
    comment: input.comment,
    isRemoved: false,
    createdAt: new Date(),
  };

  try {
    const result = await reviews().insertOne(doc);
    await notify(
      order.sellerId,
      "review_received",
      `You received a ${input.rating}-star review for "${doc.listing.title}".`,
      "/dashboard/seller"
    );
    return { _id: result.insertedId, ...doc };
  } catch (error) {
    // the unique index on orderId is the final guard against duplicates
    if ((error as { code?: number }).code === 11000) throw new ApiError(409, await duplicateMessage());
    throw error;
  }
}

async function paginate(match: Document, q: ReviewQuery) {
  const pipeline: Document[] = [
    { $match: match },
    { $sort: { createdAt: -1, _id: -1 } },
    { $skip: (q.page - 1) * q.limit },
    { $limit: q.limit },
    { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
    { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
    { $lookup: { from: "users", localField: "sellerId", foreignField: "_id", as: "seller" } },
    { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        rating: 1, comment: 1, createdAt: 1, listing: 1,
        "reviewer._id": 1, "reviewer.name": 1, "reviewer.image": 1,
        "seller._id": 1, "seller.name": 1, "seller.businessName": 1,
      },
    },
  ];

  const [data, total] = await Promise.all([reviews().aggregate(pipeline).toArray(), reviews().countDocuments(match)]);
  return {
    data,
    pagination: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  };
}

export const listMine = (user: AuthUser, q: ReviewQuery) => paginate({ reviewerId: user._id, ...visible }, q);

export function listAdmin(q: ReviewQuery) {
  const match: Document = { ...visible };
  if (q.rating) match.rating = q.rating;
  return paginate(match, q);
}

export function forOrder(user: AuthUser, orderId: string) {
  return reviews().findOne(
    { orderId: toObjectId(orderId, "order id"), reviewerId: user._id, ...visible },
    { projection: { rating: 1, comment: 1, createdAt: 1 } }
  );
}

// Public: a seller's trust score
export async function sellerSummary(sellerIdText: string) {
  const match = { sellerId: toObjectId(sellerIdText, "seller id"), ...visible };
  const [stats] = await reviews()
    .aggregate([{ $match: match }, { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } }])
    .toArray();
  const recent = await paginate(match, { page: 1, limit: 5 } as ReviewQuery);

  return {
    average: stats ? Math.round(stats.average * 10) / 10 : 0,
    count: stats?.count ?? 0,
    reviews: recent.data,
  };
}

// Public: good reviews with a real comment, for the home page
export function testimonials(limit: number) {
  return reviews()
    .aggregate([
      {
        $match: {
          rating: { $gte: 4 },
          ...visible,
          $expr: { $gte: [{ $strLenCP: "$comment" }, 20] },
        },
      },
      { $sort: { createdAt: -1 } },
      { $limit: limit },
      { $lookup: { from: "users", localField: "reviewerId", foreignField: "_id", as: "reviewer" } },
      { $unwind: { path: "$reviewer", preserveNullAndEmptyArrays: true } },
      { $project: { rating: 1, comment: 1, createdAt: 1, "reviewer.name": 1, "reviewer.image": 1 } },
    ])
    .toArray();
}

// Soft removal keeps the unique index working, so the buyer cannot post a second review
export async function remove(id: string) {
  const removed = await reviews().findOneAndUpdate(
    { _id: toObjectId(id, "review id"), ...visible },
    { $set: { isRemoved: true, removedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!removed) throw new ApiError(404, "Review not found");

  await notify(removed.reviewerId, "review_removed", "One of your reviews was removed by an admin because it broke our rules.");
}
