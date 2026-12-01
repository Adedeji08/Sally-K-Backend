import express from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import authRoutes from "./modules/auth/auth.routes.js";
import sellerRoutes from "./modules/seller/seller.routes.js";
import productRoutes from "./modules/product/product.routes.js";
import uploadRoutes from "./modules/upload/upload.routes.js";
import reviewRoutes from "./modules/review/review.routes.js";
import cartRoutes from "./modules/cart/cart.routes.js";
import orderRoutes from "./modules/order/order.routes.js";
import paymentRoutes from "./modules/payment/payment.routes.js";
import loyaltyRoutes from "./modules/loyalty/loyalty.routes.js";
import measurementRoutes from "./modules/measurement/measurement.routes.js";
import sketchRoutes from "./modules/sketch/sketch.routes.js";

export const app = express();

app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGIN, credentials: true }));
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request).rawBody = buf;
    },
  })
);
app.use(morgan(env.NODE_ENV === "production" ? "combined" : "dev"));

app.get("/health", (_req, res) => {
  res.status(200).json({ status: true, message: "Server is healthy", data: { uptime: process.uptime() } });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/sellers", sellerRoutes);
app.use("/api/v1/products", productRoutes);
app.use("/api/v1/uploads", uploadRoutes);
app.use("/api/v1/reviews", reviewRoutes);
app.use("/api/v1/cart", cartRoutes);
app.use("/api/v1/orders", orderRoutes);
app.use("/api/v1/payments", paymentRoutes);
app.use("/api/v1/rewards", loyaltyRoutes);
app.use("/api/v1/measurements", measurementRoutes);
app.use("/api/v1/sketches", sketchRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
