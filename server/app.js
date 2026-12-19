const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const healthRoutes = require("./routes/healthRoutes");
const createAuthRouter = require("./routes/authRoutes");
const createIncidentRouter = require("./routes/incidentRoutes");
const createDashboardRouter = require("./routes/dashboardRoutes");
const createIntelligenceRouter = require("./routes/intelligenceRoutes");
const createAdminRouter = require("./routes/adminRoutes");
const createSlaRouter = require("./routes/slaRoutes");
const createKnowledgeRouter = require("./routes/knowledgeRoutes");
const createNotificationRouter = require("./routes/notificationRoutes");
const createReportRouter = require("./routes/reportRoutes");
const notFound = require("./middleware/notFound");
const errorHandler = require("./middleware/errorHandler");

const app = express();

app.use(helmet());
app.use(cors());
app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/auth", createAuthRouter());
app.use("/api/incidents", createIncidentRouter());
app.use("/api/dashboard", createDashboardRouter());
app.use("/api/intelligence", createIntelligenceRouter());
app.use("/api/admin", createAdminRouter());
app.use("/api/sla", createSlaRouter());
app.use("/api/knowledge", createKnowledgeRouter());
app.use("/api/notifications", createNotificationRouter());
app.use("/api/reports", createReportRouter());
app.use(notFound);
app.use(errorHandler);

module.exports = app;
