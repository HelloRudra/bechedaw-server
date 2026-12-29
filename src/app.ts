import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectDB, getDb } from "./config/db.js";

const app = express();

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

// Unknown routes return JSON instead of an HTML error page
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Basic error handler
app.use((err: Error, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

export default app;