import "dotenv/config";
import { connectDB } from "../config/db.js";

const db = await connectDB();

const listings = db.collection("listings");
await listings.createIndex({ status: 1, isDeleted: 1, createdAt: -1 });
await listings.createIndex({ status: 1, categoryId: 1, price: 1 });
await listings.createIndex({ sellerId: 1, createdAt: -1 });
await listings.createIndex({ views: -1 });

const orders = db.collection("orders");
await orders.createIndex({ buyerId: 1, createdAt: -1 });
await orders.createIndex({ sellerId: 1, createdAt: -1 });
await orders.createIndex({ listingId: 1, status: 1 });

const payments = db.collection("payments");
await payments.createIndex({ transactionId: 1 }, { unique: true });
await payments.createIndex({ stripeSessionId: 1 }, { unique: true, sparse: true });
await payments.createIndex({ orderId: 1 }, { unique: true, partialFilterExpression: { status: "paid" } });

// One open seller application per user
await db.collection("sellerApplications").createIndex(
  { userId: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);

// One review per order, enforced by the database itself
const reviews = db.collection("reviews");
await reviews.createIndex({ orderId: 1 }, { unique: true });
await reviews.createIndex({ sellerId: 1, createdAt: -1 });
await reviews.createIndex({ createdAt: -1 });

await db.collection("users").createIndex({ role: 1, createdAt: -1 });
await db.collection("notifications").createIndex({ userId: 1, createdAt: -1 });

console.log("Indexes ready");
process.exit(0);
