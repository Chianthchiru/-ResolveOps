const express = require("express");
const { analyzeIncident, findDuplicates } = require("../controllers/intelligenceController");
const { authenticate } = require("../middleware/auth");

function createIntelligenceRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.post("/analyze", analyzeIncident);
  router.post("/duplicates", findDuplicates);
  return router;
}

module.exports = createIntelligenceRouter;
