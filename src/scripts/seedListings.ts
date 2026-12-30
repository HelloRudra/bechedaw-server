import "dotenv/config";
import { connectDB } from "../config/db.js";

const db = await connectDB();
const col = db.collection("listings");

// Remove all demo listings: npm run seed:listings -- --clear
if (process.argv[2] === "--clear") {
  const res = await col.deleteMany({ isDemo: true });
  console.log("Removed demo listings:", res.deletedCount);
  process.exit(0);
}

const email = process.argv[2];
if (!email) {
  console.error("Usage: npm run seed:listings -- seller@email.com");
  process.exit(1);
}

const seller = await db.collection("users").findOne({ email });
if (!seller) {
  console.error("No user found with that email");
  process.exit(1);
}

const categories = await db.collection("categories").find({ isActive: true }).toArray();
if (categories.length === 0) {
  console.error("No categories found. Run: npm run seed:categories");
  process.exit(1);
}

const names: Record<string, string[]> = {
  electronics: ["Used iPhone 12", "Dell Latitude Laptop", "Canon DSLR Camera", "Sony Headphones", "Samsung Smart TV"],
  furniture: ["Wooden Study Table", "Three Seater Sofa", "Queen Size Bed", "Steel Wardrobe", "Dining Table Set"],
  vehicles: ["Honda CB Shine", "Yamaha FZ Bike", "Mountain Bicycle", "Toyota Axio 2014", "Electric Scooter"],
  books: ["HSC Physics Set", "Programming Textbooks", "Novel Collection", "Medical Reference Book", "English Grammar Guide"],
  fashion: ["Leather Jacket", "Running Shoes", "Formal Shirt Pack", "Winter Coat", "Designer Handbag"],
  "home appliances": ["Walton Refrigerator", "Rice Cooker", "Ceiling Fan", "Microwave Oven", "Washing Machine"],
};
const conditions = ["new", "like-new", "used", "refurbished"];
const locations = ["Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Khulna"];

await col.deleteMany({ isDemo: true }); // so you can run it again safely

const docs = Array.from({ length: 30 }, (_, i) => {
  const category = categories[i % categories.length];
  const list = names[category.name.toLowerCase()] ?? ["Pre-owned item"];
  const now = new Date(Date.now() - i * 3_600_000 * 5);
  return {
    title: list[Math.floor(i / categories.length) % list.length],
    description: `Well kept ${category.name.toLowerCase()} item in good working order. Pickup or delivery can be arranged. Serious buyers only, price is slightly negotiable.`,
    images: [`https://picsum.photos/seed/bechedaw-${i}/600/450`],
    price: (Math.floor(Math.random() * 1200) + 10) * 50,
    categoryId: category._id,
    condition: conditions[i % conditions.length],
    location: locations[i % locations.length],
    sellerId: seller._id,
    status: "approved",
    isFeatured: i % 7 === 0,
    views: Math.floor(Math.random() * 300),
    isDeleted: false,
    isDemo: true,
    createdAt: now,
    updatedAt: now,
  };
});

await col.insertMany(docs);
console.log("Demo listings created:", docs.length);
process.exit(0);