import { MongoClient, Db } from "mongodb";

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectDB(): Promise<Db> {
  // If we already connected, reuse the same connection
  if (db) return db;

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set in .env");

  client = new MongoClient(uri);
  await client.connect();
  db = client.db(process.env.DB_NAME || "bechedaw");
  console.log("MongoDB connected");
  return db;
}

export function getDb(): Db {
  if (!db) throw new Error("Database not connected yet");
  return db;
}