import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import type { AuthUser } from "../../types/express.js";

const col = (name: string) => getDb().collection(name);
const MONTHS = 6;

// ["2026-08", ..., "2027-01"]: the last N months, oldest first
function lastMonths(n: number) {
  const now = new Date();
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

const monthOf = (field: string) => ({ $dateToString: { format: "%Y-%m", date: field } });

// Months with no data still appear in the chart, with zeros
function fillMonths<F extends string>(keys: string[], rows: Document[], fields: readonly F[]) {
  const byMonth = new Map(rows.map((r) => [String(r._id), r]));
  return keys.map((month) => {
    const row = byMonth.get(month);
    const values = {} as Record<F, number>;
    for (const f of fields) values[f] = (row?.[f] as number) ?? 0;
    return { month, ...values };
  });
}

const countsOf = (rows: Document[]) => Object.fromEntries(rows.map((r) => [String(r._id), r.count as number]));

function listingCounts(rows: Document[]) {
  const c = countsOf(rows);
  const counts = { active: c.approved ?? 0, pending: c.pending ?? 0, sold: c.sold ?? 0, rejected: c.rejected ?? 0 };
  return { ...counts, total: counts.active + counts.pending + counts.sold + counts.rejected };
}

// ---------------------------------------------------------------
// Buyer
// ---------------------------------------------------------------
export async function userStats(user: AuthUser) {
  const months = lastMonths(MONTHS);
  const since = new Date(`${months[0]}-01T00:00:00.000Z`);

  const [totals, wish, recentOrders, recentReviews, monthly, byStatus] = await Promise.all([
    col("orders")
      .aggregate([
        { $match: { buyerId: user._id, paymentStatus: "paid" } },
        { $group: { _id: null, orders: { $sum: 1 }, spent: { $sum: "$amount" } } },
      ])
      .toArray(),
    col("users")
      .aggregate([
        { $match: { _id: user._id } },
        { $project: { _id: 0, count: { $size: { $ifNull: ["$wishlist", []] } } } },
      ])
      .toArray(),
    col("orders")
      .aggregate([
        { $match: { buyerId: user._id } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        { $project: { listing: 1, amount: 1, status: 1, paymentStatus: 1, createdAt: 1 } },
      ])
      .toArray(),
    col("reviews")
      .aggregate([
        { $match: { reviewerId: user._id, isRemoved: { $ne: true } } },
        { $sort: { createdAt: -1 } },
        { $limit: 3 },
        { $project: { rating: 1, comment: 1, listing: 1, createdAt: 1 } },
      ])
      .toArray(),
    col("orders")
      .aggregate([
        { $match: { buyerId: user._id, paymentStatus: "paid", paidAt: { $gte: since } } },
        { $group: { _id: monthOf("$paidAt"), spent: { $sum: "$amount" }, orders: { $sum: 1 } } },
      ])
      .toArray(),
    col("orders")
      .aggregate([
        { $match: { buyerId: user._id } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  return {
    totalOrders: totals[0]?.orders ?? 0,
    totalSpent: totals[0]?.spent ?? 0,
    wishlistCount: wish[0]?.count ?? 0,
    recentOrders,
    recentReviews,
    monthlySpending: fillMonths(months, monthly, ["spent", "orders"]),
    ordersByStatus: byStatus.map((r) => ({ status: r._id, count: r.count })),
  };
}

// ---------------------------------------------------------------
// Seller
// ---------------------------------------------------------------
export async function sellerStats(user: AuthUser) {
  const months = lastMonths(MONTHS);
  const since = new Date(`${months[0]}-01T00:00:00.000Z`);

  const [listingRows, totals, pendingShipments, recentOrders, monthly, topListings, rating] = await Promise.all([
    col("listings")
      .aggregate([
        { $match: { sellerId: user._id, isDeleted: { $ne: true } } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
    col("orders")
      .aggregate([
        { $match: { sellerId: user._id, paymentStatus: "paid" } },
        { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: "$amount" } } },
      ])
      .toArray(),
    col("orders").countDocuments({ sellerId: user._id, status: "confirmed" }),
    col("orders")
      .aggregate([
        { $match: { sellerId: user._id, paymentStatus: "paid" } },
        { $sort: { createdAt: -1 } },
        { $limit: 5 },
        { $project: { listing: 1, amount: 1, status: 1, createdAt: 1, "shippingAddress.fullName": 1 } },
      ])
      .toArray(),
    col("orders")
      .aggregate([
        { $match: { sellerId: user._id, paymentStatus: "paid", paidAt: { $gte: since } } },
        { $group: { _id: monthOf("$paidAt"), revenue: { $sum: "$amount" }, orders: { $sum: 1 } } },
      ])
      .toArray(),
    col("listings")
      .aggregate([
        { $match: { sellerId: user._id, isDeleted: { $ne: true }, status: { $in: ["approved", "sold"] } } },
        { $sort: { views: -1 } },
        { $limit: 5 },
        { $project: { title: 1, views: 1, price: 1, status: 1 } },
      ])
      .toArray(),
    col("reviews")
      .aggregate([
        { $match: { sellerId: user._id, isRemoved: { $ne: true } } },
        { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  return {
    listings: listingCounts(listingRows),
    totalOrders: totals[0]?.orders ?? 0,
    totalRevenue: totals[0]?.revenue ?? 0,
    pendingShipments,
    rating: { average: rating[0] ? Math.round(rating[0].average * 10) / 10 : 0, count: rating[0]?.count ?? 0 },
    recentOrders,
    topListings,
    monthly: fillMonths(months, monthly, ["revenue", "orders"]),
  };
}

// ---------------------------------------------------------------
// Admin: platform-wide
// ---------------------------------------------------------------
export async function adminStats() {
  const months = lastMonths(MONTHS);
  const since = new Date(`${months[0]}-01T00:00:00.000Z`);

  const [users, sellerRows, listingRows, totals, monthlyOrders, monthlyListings, categories, topSellers, pendingApps, appRows] =
    await Promise.all([
      col("users").countDocuments({ role: "user" }),
      col("users")
        .aggregate([{ $match: { role: "seller" } }, { $group: { _id: "$sellerStatus", count: { $sum: 1 } } }])
        .toArray(),
      col("listings")
        .aggregate([
          { $match: { isDeleted: { $ne: true } } },
          { $group: { _id: "$status", count: { $sum: 1 } } },
        ])
        .toArray(),
      col("orders")
        .aggregate([
          { $match: { paymentStatus: "paid" } },
          { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: "$amount" } } },
        ])
        .toArray(),
      col("orders")
        .aggregate([
          { $match: { paymentStatus: "paid", paidAt: { $gte: since } } },
          { $group: { _id: monthOf("$paidAt"), orders: { $sum: 1 }, revenue: { $sum: "$amount" } } },
        ])
        .toArray(),
      col("listings")
        .aggregate([
          { $match: { isDeleted: { $ne: true }, createdAt: { $gte: since } } },
          { $group: { _id: monthOf("$createdAt"), listings: { $sum: 1 } } },
        ])
        .toArray(),
      // most popular categories by listing count
      col("listings")
        .aggregate([
          { $match: { isDeleted: { $ne: true } } },
          { $group: { _id: "$categoryId", count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 6 },
          { $lookup: { from: "categories", localField: "_id", foreignField: "_id", as: "category" } },
          { $unwind: { path: "$category", preserveNullAndEmptyArrays: true } },
          { $project: { _id: 0, count: 1, name: { $ifNull: ["$category.name", "Uncategorized"] } } },
        ])
        .toArray(),
      // orders, revenue and listings per seller
      col("orders")
        .aggregate([
          { $match: { paymentStatus: "paid" } },
          { $group: { _id: "$sellerId", orders: { $sum: 1 }, revenue: { $sum: "$amount" } } },
          { $sort: { revenue: -1 } },
          { $limit: 5 },
          { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "seller" } },
          { $unwind: { path: "$seller", preserveNullAndEmptyArrays: true } },
          {
            $lookup: {
              from: "listings",
              let: { sid: "$_id" },
              pipeline: [
                { $match: { $expr: { $eq: ["$sellerId", "$$sid"] }, isDeleted: { $ne: true } } },
                { $count: "n" },
              ],
              as: "listingCount",
            },
          },
          {
            $project: {
              _id: 0,
              orders: 1,
              revenue: 1,
              name: { $ifNull: ["$seller.businessName", "$seller.name"] },
              listings: { $ifNull: [{ $arrayElemAt: ["$listingCount.n", 0] }, 0] },
            },
          },
        ])
        .toArray(),
      col("sellerApplications").countDocuments({ status: "pending" }),
      col("sellerApplications")
        .aggregate([
          { $match: { createdAt: { $gte: since } } },
          { $group: { _id: { month: monthOf("$createdAt"), status: "$status" }, count: { $sum: 1 } } },
        ])
        .toArray(),
    ]);

  const sellers = countsOf(sellerRows);

  const trend = new Map<string, { applied: number; approved: number; rejected: number }>();
  for (const r of appRows) {
    const entry = trend.get(r._id.month) ?? { applied: 0, approved: 0, rejected: 0 };
    entry.applied += r.count;
    if (r._id.status === "approved") entry.approved += r.count;
    if (r._id.status === "rejected") entry.rejected += r.count;
    trend.set(r._id.month, entry);
  }

  const ordersByMonth = fillMonths(months, monthlyOrders, ["orders", "revenue"]);
  const listingsByMonth = fillMonths(months, monthlyListings, ["listings"]);

  return {
    totalUsers: users,
    sellers: {
      pending: sellers.pending ?? 0,
      approved: sellers.approved ?? 0,
      rejected: sellers.rejected ?? 0,
      total: (sellers.pending ?? 0) + (sellers.approved ?? 0),
    },
    listings: listingCounts(listingRows),
    totalOrders: totals[0]?.orders ?? 0,
    totalRevenue: totals[0]?.revenue ?? 0,
    pendingApplications: pendingApps,
    monthly: months.map((month, i) => ({
      month,
      orders: ordersByMonth[i].orders,
      revenue: ordersByMonth[i].revenue,
      listings: listingsByMonth[i].listings,
    })),
    popularCategories: categories,
    topSellers,
    applicationTrend: months.map((month) => ({
      month,
      ...(trend.get(month) ?? { applied: 0, approved: 0, rejected: 0 }),
    })),
  };
}
