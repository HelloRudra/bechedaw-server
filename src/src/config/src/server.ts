import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectDB, getDb } from "./config/db.js";

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

// Make sure the database is connected before handling any request
app.use(async (req, res, next) => {
  try {
    await connectDB();
    next();
  } catch (error) {
    next(error);
  }
});

app.get("/", (req, res) => {
  res.json({ message: "Bechedaw API is running" });
});

app.get("/api/health", async (req, res) => {
  const collections = await getDb().listCollections().toArray();
  res.json({
    success: true,
    status: "ok",
    database: "connected",
    collections: collections.length,
  });
});

app.get("/api/test-insert", async (req, res) => {
  const result = await getDb().collection("test").insertOne({
    message: "Hello from Bechedaw",
    createdAt: new Date(),
  });
  res.json({ success: true, insertedId: result.insertedId });
});

// Basic error handler: sends JSON instead of an ugly HTML error page
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});