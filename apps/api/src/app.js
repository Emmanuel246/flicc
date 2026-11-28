const express = require("express");
const cors = require("cors");
const config = require("./config");
const errorHandler = require("./middleware/error-handler");

const healthRoutes = require("./routes/health");
const ordersRoutes = require("./routes/orders");
const tapRoutes = require("./routes/tap");
const cardsRoutes = require("./routes/cards");
const merchantsRoutes = require("./routes/merchants");
const networkRoutes = require("./routes/network");
const simRoutes = require("./routes/sim");
const demoRoutes = require("./routes/demo");
const gatewayRoutes = require("./routes/gateway");

const app = express();

app.use(cors({ origin: config.CORS_ORIGIN }));
app.use(express.json());

// Safe request logging
app.use((req, res, next) => {
  if (config.LOG_LEVEL === "debug" || config.LOG_LEVEL === "info") {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  }
  next();
});

// API Routes
app.use("/api", healthRoutes);
app.use("/api", ordersRoutes);
app.use("/api", tapRoutes);
app.use("/api", cardsRoutes);
app.use("/api", merchantsRoutes);
app.use("/api", networkRoutes);
app.use("/api", simRoutes);
app.use("/api", demoRoutes);
app.use("/api", gatewayRoutes);

// Centralized error handler
app.use(errorHandler);

module.exports = app;
