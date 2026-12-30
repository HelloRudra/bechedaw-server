import "dotenv/config";
import { connectDB } from "../config/db.js";

const starter = [
  { name: "Electronics", description: "Phones, laptops, cameras and gadgets" },
  { name: "Furniture", description: "Sofas, beds, tables and storage" },
  { name: "Vehicles", description: "Cars, motorbikes and bicycles" },
  { name: "Books", description: "Textbooks, novels and study material" },
  { name: "Fashion", description: "Clothing, shoes and accessories" },
  { name: "Home Appliances", description: "Fridges, fans, cookers and more" },
];

const db = await connectDB();
const col = db.collection("categories");

// The database itself now refuses duplicate names
await col.createIndex({ name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });

for (const c of starter) {
  await col.updateOne(
    { name: c.name },
    { $setOnInsert: { ...c, image: "", isActive: true, createdAt: new Date() } },
    { upsert: true }
  );
}

console.log("Categories ready:", await col.countDocuments());
process.exit(0);