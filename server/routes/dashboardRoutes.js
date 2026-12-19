const express = require("express");
const { getDashboardSummary } = require("../controllers/dashboardController");
const { authenticate } = require("../middleware/auth");

function createDashboardRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.get("/summary", getDashboardSummary);
  return router;
}

module.exports = createDashboardRouter;
