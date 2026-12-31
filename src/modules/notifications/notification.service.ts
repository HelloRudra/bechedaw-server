import type { ObjectId } from "mongodb";
import { getDb } from "../../config/db.js";

// A failed notification must never break a payment, so errors are only logged
export async function notify(userId: ObjectId, type: string, message: string, link = "") {
  try {
    await getDb().collection("notifications").insertOne({
      userId,
      type,
      message,
      link,
      isRead: false,
      createdAt: new Date(),
    });
  } catch (error) {
    console.error("Notification failed:", error);
  }
}