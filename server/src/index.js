import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import rateLimit from "express-rate-limit";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { connectDB } from "./config/db.js";
import routes from "./routes/index.js";
import { notFoundHandler, errorHandler } from "./middleware/errorHandler.js";
import {
  startScheduler,
  backfillUpcoming,
} from "./services/reminderService.js";
import { initPush } from "./services/pushNotificationService.js";
import { ensureUploadDirs } from "./config/uploads.js";
import { publicAppUrl } from "./config/publicUrl.js";

ensureUploadDirs();

const app = express();
if (process.env.RENDER) app.set("trust proxy", 1);

app.use((req, res, next) => {
  const isAdminPage = req.path === "/admin.html";

  const securityMiddleware = helmet(
    isAdminPage
      ? {
          contentSecurityPolicy: {
            useDefaults: true,
            directives: {
              "script-src-elem": ["'self'", "'unsafe-inline'"],
              "script-src-attr": ["'unsafe-inline'"],
            },
          },
        }
      : {},
  );

  securityMiddleware(req, res, next);
});

const allowedClientOrigins = (
  process.env.CLIENT_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "http://localhost:5173"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedClientOrigins.includes(origin))
        return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use(morgan("dev"));
app.use(
  "/api",
  rateLimit({
    windowMs: 60_000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

app.use("/api", routes);
const clientDist = fileURLToPath(
  new URL("../../client/dist/", import.meta.url),
);
if (existsSync(path.join(clientDist, "index.html"))) {
  app.use(express.static(clientDist));
  app.get("*", (req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/")) return next();
    res.sendFile(
      path.join(clientDist, "index.html"),
      (error) => error && next(error),
    );
  });
}
app.use(notFoundHandler);
app.use(errorHandler);

const PORT = process.env.PORT || 5001;

connectDB(process.env.MONGO_URI)
  .then(async () => {
    initPush();
    if (process.env.ENABLE_SCHEDULER !== "false") {
      const { inserted } = await backfillUpcoming();
      if (inserted) console.log(`[reminders] backfilled ${inserted}`);
      startScheduler();
    }
    app.listen(PORT, "0.0.0.0", () =>
      console.log(`[api] listening on 0.0.0.0:${PORT}`),
    );
  })
  .catch((err) => {
    console.error("[db] connection failed:", err.message);
    process.exit(1);
  });

export default app;
