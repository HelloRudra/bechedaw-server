import express from "express";
import cors from "cors";
import "dotenv/config";
import { connectDB, getDb } from "./config/db.js";
import routes from "./routes/index.js";
import { ZodError } from "zod";
import { ApiError } from "./utils/ApiError.js";

const app = express();

app.use(
  cors({
    origin: process.env.CLIENT_URL,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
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

// All feature routes live here (must be BEFORE the 404 handler)
app.use("/api", routes);

// Unknown routes return JSON instead of an HTML error page
app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Central error handler: always sends clean JSON
app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors: err.issues.map((i) => ({ field: i.path.join("."), message: i.message })),
    });
  }
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error(err);
  res.status(500).json({ success: false, message: "Internal server error" });
});

export default app;