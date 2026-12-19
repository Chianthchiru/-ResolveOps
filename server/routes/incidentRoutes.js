const express = require("express");
const {
  addComment,
  assignIncident,
  changeIncidentStatus,
  createIncident,
  deleteIncident,
  getIncident,
  listIncidents,
  updateIncident,
} = require("../controllers/incidentController");
const { authenticate } = require("../middleware/auth");

function createIncidentRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.post("/", createIncident);
  router.get("/", listIncidents);
  router.get("/:id", getIncident);
  router.patch("/:id", updateIncident);
  router.delete("/:id", deleteIncident);
  router.patch("/:id/assign", assignIncident);
  router.patch("/:id/status", changeIncidentStatus);
  router.post("/:id/comments", addComment);
  return router;
}

module.exports = createIncidentRouter;
