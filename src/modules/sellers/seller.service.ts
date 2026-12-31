import type { Document } from "mongodb";
import { getDb } from "../../config/db.js";
import { ApiError } from "../../utils/ApiError.js";
import { toObjectId } from "../../utils/objectId.js";
import type { AuthUser } from "../../types/express.js";
import { notify } from "../notifications/notification.service.js";
import type { ApplyInput, AppQuery } from "./seller.validation.js";

const apps = () => getDb().collection("sellerApplications");
const users = () => getDb().collection("users");

export async function apply(user: AuthUser, input: ApplyInput) {
  if (user.role === "seller") throw new ApiError(400, "You already have a seller account");
  if (user.role !== "user") throw new ApiError(403, "This account cannot apply to sell");

  const open = await apps().findOne({ userId: user._id, status: "pending" });
  if (open) throw new ApiError(409, "Your application is already under review");

  const doc = { userId: user._id, ...input, status: "pending", createdAt: new Date() };
  try {
    const result = await apps().insertOne(doc);
    return { _id: result.insertedId, ...doc };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new ApiError(409, "Your application is already under review");
    throw error;
  }
}

export function latestMine(user: AuthUser) {
  return apps().find({ userId: user._id }).sort({ createdAt: -1 }).limit(1).next();
}

export async function list(q: AppQuery) {
  const match: Document = {};
  if (q.status) match.status = q.status;

  const [data, total] = await Promise.all([
    apps()
      .aggregate([
        { $match: match },
        { $sort: { createdAt: -1 } },
        { $skip: (q.page - 1) * q.limit },
        { $limit: q.limit },
        { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "user" } },
        { $unwind: { path: "$user", preserveNullAndEmptyArrays: true } },
        {
          $project: {
            businessName: 1, businessDescription: 1, nidOrDocument: 1, status: 1,
            rejectionReason: 1, createdAt: 1, reviewedAt: 1,
            "user._id": 1, "user.name": 1, "user.email": 1, "user.image": 1,
          },
        },
      ])
      .toArray(),
    apps().countDocuments(match),
  ]);

  return {
    data,
    pagination: { page: q.page, limit: q.limit, total, totalPages: Math.max(1, Math.ceil(total / q.limit)) },
  };
}

export async function review(admin: AuthUser, id: string, status: "approved" | "rejected", reason?: string) {
  const now = new Date();
  const application = await apps().findOneAndUpdate(
    { _id: toObjectId(id, "application id"), status: "pending" },
    {
      $set: {
        status,
        reviewedBy: admin._id,
        reviewedAt: now,
        ...(status === "rejected" ? { rejectionReason: reason ?? "" } : {}),
      },
    },
    { returnDocument: "after" }
  );
  if (!application) throw new ApiError(409, "Application not found or already reviewed");

  if (status === "approved") {
    await users().updateOne(
      { _id: application.userId, role: "user" },
      {
        $set: {
          role: "seller",
          sellerStatus: "approved",
          businessName: application.businessName,
          businessDescription: application.businessDescription,
          updatedAt: now,
        },
      }
    );
    await notify(application.userId, "seller_approved", "Your seller application was approved. You can now create listings.", "/dashboard/seller");
  } else {
    await notify(
      application.userId,
      "seller_rejected",
      `Your seller application was rejected.${reason ? ` Reason: ${reason}` : ""}`,
      "/dashboard/user/become-seller"
    );
  }
  return application;
}
