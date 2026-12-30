import "dotenv/config";
import { connectDB } from "../config/db.js";

const db = await connectDB();
const l = db.collection("listings");

await l.createIndex({ status: 1, isDeleted: 1, createdAt: -1 });
await l.createIndex({ status: 1, categoryId: 1, price: 1 });
await l.createIndex({ sellerId: 1, createdAt: -1 });
await l.createIndex({ views: -1 });

console.log("Listing indexes ready");
process.exit(0);