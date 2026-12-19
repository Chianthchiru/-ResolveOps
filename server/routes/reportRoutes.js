const express = require("express");
const { exportIncidentsCsv, exportSummaryCsv, getReportSummary } = require("../controllers/reportController");
const { authenticate, authorizeRoles } = require("../middleware/auth");

function createReportRouter() {
  const router = express.Router();
  router.use(authenticate, authorizeRoles("Admin"));
  router.get("/summary", getReportSummary);
  router.get("/summary.csv", exportSummaryCsv);
  router.get("/incidents.csv", exportIncidentsCsv);
  return router;
}

module.exports = createReportRouter;
