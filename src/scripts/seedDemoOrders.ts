import "dotenv/config";
import crypto from "node:crypto";
import { connectDB } from "../config/db.js";

const db = await connectDB();

// Remove everything this script created: npx tsx src/scripts/seedDemoOrders.ts --clear
if (process.argv[2] === "--clear") {
  const o = await db.collection("orders").deleteMany({ isDemo: true });
  const p = await db.collection("payments").deleteMany({ isDemo: true });
  console.log(`Removed ${o.deletedCount} demo orders and ${p.deletedCount} demo payments`);
  process.exit(0);
}

const email = process.argv[2];
if (!email) {
  console.error("Usage: npx tsx src/scripts/seedDemoOrders.ts buyer@email.com");
  process.exit(1);
}

const buyer = await db.collection("users").findOne({ email });
if (!buyer) {
  console.error("No user found with that email");
  process.exit(1);
}

const listings = await db
  .collection("listings")
  .find({ isDemo: true, sellerId: { $ne: buyer._id } })
  .limit(24)
  .toArray();
if (listings.length === 0) {
  console.error("No demo listings found (or they all belong to this buyer). Run: npm run seed:listings -- seller@email.com");
  process.exit(1);
}

await db.collection("orders").deleteMany({ isDemo: true });
await db.collection("payments").deleteMany({ isDemo: true });

const statuses = ["delivered", "delivered", "shipped", "confirmed"];
const orders = listings.map((l, i) => {
  const at = new Date(Date.now() - (Math.floor((i / listings.length) * 150) + 1) * 86_400_000);
  return {
    buyerId: buyer._id,
    sellerId: l.sellerId,
    listingId: l._id,
    listing: { title: l.title, image: l.images?.[0] ?? "", price: l.price },
    amount: l.price,
    status: statuses[i % statuses.length],
    paymentStatus: "paid",
    shippingAddress: { fullName: buyer.name, phone: "+8801700000000", address: "House 12, Road 5, Dhanmondi", city: "Dhaka", postalCode: "1209" },
    timeline: [
      { status: "pending", at, note: "Order placed" },
      { status: "confirmed", at, note: "Payment received" },
    ],
    paidAt: at,
    createdAt: at,
    updatedAt: at,
    isDemo: true,
  };
});

const inserted = await db.collection("orders").insertMany(orders);

await db.collection("payments").insertMany(
  orders.map((o, i) => ({
    orderId: inserted.insertedIds[i],
    buyerId: buyer._id,
    transactionId: `DEMO-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    amount: o.amount,
    amountMinor: Math.round(o.amount * 100),
    currency: "bdt",
    method: "card",
    status: "paid",
    paidAt: o.paidAt,
    createdAt: o.createdAt,
    isDemo: true,
  }))
);

console.log(`Created ${orders.length} demo orders and payments for ${email}`);
process.exit(0);
