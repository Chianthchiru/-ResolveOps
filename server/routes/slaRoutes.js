const express = require("express");
const { listSlaRisks } = require("../controllers/slaController");
const { authenticate } = require("../middleware/auth");

function createSlaRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.get("/risks", listSlaRisks);
  return router;
}

module.exports = createSlaRouter;
