const express = require("express");
const { listNotifications, markAllNotificationsRead, setNotificationRead } = require("../controllers/notificationController");
const { authenticate } = require("../middleware/auth");

function createNotificationRouter() {
  const router = express.Router();
  router.use(authenticate);
  router.get("/", listNotifications);
  router.post("/read-all", markAllNotificationsRead);
  router.patch("/:id/read", setNotificationRead);
  return router;
}

module.exports = createNotificationRouter;
