import type { Document, ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import type { AuthUser } from "../../types/express.js";
import { notify } from "../notifications/notification.service.js";
import type { UserQuery } from "./admin.validation.js";

const users = () => getDb().collection("users");

// Only these fields ever leave the server
const SAFE = {
  name: 1, email: 1, image: 1, phone: 1, address: 1, role: 1, sellerStatus: 1,
  businessName: 1, businessDescription: 1, isBanned: 1, createdAt: 1,
};

export async function listUsers(q: UserQuery) {
  const match: Document = { role: q.role };
  if (q.role === "seller" && q.sellerStatus) match.sellerStatus = q.sellerStatus;
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    match.$or = [{ name: rx }, { email: rx }];
  }

  const [data, total] = await Promise.all([
    users()
      .find(match, { projection: SAFE })
      .sort({ createdAt: -1, _id: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .toArray(),
    users().countDocuments(match),
  ]);

  return {
    data,
    pagination: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  };
}

export async function userDetail(id: string) {
  const _id = toObjectId(id, "user id");
  const user = await users().findOne({ _id }, { projection: SAFE });
  if (!user) throw new ApiError(404, "User not found");

  const db = getDb();
  const [orders, listings, totalOrders, totalListings, totalSales] = await Promise.all([
    db.collection("orders").find({ buyerId: _id }).sort({ createdAt: -1 }).limit(5)
      .project({ listing: 1, amount: 1, status: 1, paymentStatus: 1, createdAt: 1 }).toArray(),
    db.collection("listings").find({ sellerId: _id, isDeleted: { $ne: true } }).sort({ createdAt: -1 }).limit(5)
      .project({ title: 1, price: 1, status: 1, createdAt: 1 }).toArray(),
    db.collection("orders").countDocuments({ buyerId: _id }),
    db.collection("listings").countDocuments({ sellerId: _id, isDeleted: { $ne: true } }),
    db.collection("orders").countDocuments({ sellerId: _id, paymentStatus: "paid" }),
  ]);

  return { user, orders, listings, stats: { orders: totalOrders, listings: totalListings, sales: totalSales } };
}

// Admin accounts can never be changed from here
async function findTarget(id: string) {
  const user = await users().findOne({ _id: toObjectId(id, "user id") });
  if (!user) throw new ApiError(404, "User not found");
  if (user.role === "admin") throw new ApiError(400, "Admin accounts cannot be changed here");
  return user;
}

// A banned or suspended seller must disappear from the marketplace
async function hideListings(sellerId: ObjectId, reason: string) {
  await getDb().collection("listings").updateMany(
    { sellerId, status: "approved" },
    { $set: { status: "rejected", rejectionReason: reason, isFeatured: false, updatedAt: new Date() } }
  );
}

export async function setBanned(id: string, isBanned: boolean) {
  const user = await findTarget(id);
  await users().updateOne({ _id: user._id }, { $set: { isBanned, updatedAt: new Date() } });
  if (isBanned && user.role === "seller") await hideListings(user._id, "The seller account was banned");
}

export async function promote(id: string) {
  const user = await findTarget(id);
  if (user.role !== "user") throw new ApiError(400, "Only buyer accounts can be promoted");

  await users().updateOne(
    { _id: user._id },
    { $set: { role: "seller", sellerStatus: "approved", updatedAt: new Date() } }
  );
  await notify(user._id, "seller_approved", "An admin made you a seller. You can now create listings.", "/dashboard/seller");
}

export async function setSellerStatus(id: string, status: "approved" | "rejected", reason?: string) {
  const user = await findTarget(id);
  if (user.role !== "seller") throw new ApiError(400, "This account is not a seller");

  await users().updateOne({ _id: user._id }, { $set: { sellerStatus: status, updatedAt: new Date() } });

  if (status === "approved") {
    await notify(user._id, "seller_approved", "Your seller account is approved. You can now create listings.", "/dashboard/seller");
  } else {
    await hideListings(user._id, reason || "The seller account was suspended");
    await notify(user._id, "seller_rejected", `Your seller account was suspended.${reason ? ` Reason: ${reason}` : ""}`);
  }
}
