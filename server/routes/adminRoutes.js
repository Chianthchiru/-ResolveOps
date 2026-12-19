const express = require("express");
const { getAssignmentRecommendations, listEngineers, updateEngineerSpecializations } = require("../controllers/adminController");
const { authenticate, authorizeRoles } = require("../middleware/auth");

function createAdminRouter() {
  const router = express.Router();
  router.use(authenticate, authorizeRoles("Admin"));
  router.get("/engineers", listEngineers);
  router.patch("/engineers/:id/specializations", updateEngineerSpecializations);
  router.get("/incidents/:id/assignment-recommendations", getAssignmentRecommendations);
  return router;
}

module.exports = createAdminRouter;
