const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const Notification = require("../models/Notification");
const { scopeForUser } = require("../services/incidentAccess");
const { checkSlaNotifications } = require("../services/notifications");

const MAX_LIMIT = 100;

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function visibleIncidentIds(user, incidentIds) {
  if (!incidentIds.length) return [];
  const incidents = await Incident.find({ ...scopeForUser(user), _id: { $in: incidentIds } }).select("_id").lean();
  return incidents.map((incident) => incident._id);
}

async function listNotifications(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 50);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      throw httpError(400, "Page must be positive and limit must be between 1 and 100");
    }

    await checkSlaNotifications(req.user);
    const allIncidentIds = await Notification.distinct("incident", { recipient: req.user._id });
    const visibleIds = await visibleIncidentIds(req.user, allIncidentIds);
    const visibleSet = new Set(visibleIds.map((id) => id.toString()));
    const filter = { recipient: req.user._id, incident: { $in: visibleIds } };
    const [records, unreadCount, total] = await Promise.all([
      Notification.find(filter)
        .populate("incident", "incidentId title")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments({ ...filter, readAt: null }),
      Notification.countDocuments(filter),
    ]);
    const notifications = records
      .filter((record) => record.incident && visibleSet.has(record.incident._id.toString()))
      .map((record) => ({
        _id: record._id,
        type: record.type,
        message: record.message,
        readAt: record.readAt,
        createdAt: record.createdAt,
        incident: record.incident,
      }));
    return res.status(200).json({
      status: "success",
      data: {
        notifications,
        unreadCount,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        slaCheck: "SLA notification checks run when an authenticated user requests this endpoint; no continuous background worker is configured.",
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function setNotificationRead(req, res, next) {
  try {
    if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, "Invalid notification ID");
    const notification = await Notification.findOne({ _id: req.params.id, recipient: req.user._id }).select("incident readAt");
    if (!notification) throw httpError(404, "Notification not found");
    const visible = await Incident.exists({ _id: notification.incident, ...scopeForUser(req.user) });
    if (!visible) throw httpError(404, "Notification not found");
    if (!notification.readAt) {
      notification.readAt = new Date();
      await notification.save();
    }
    return res.status(200).json({ status: "success", data: { readAt: notification.readAt } });
  } catch (error) {
    return next(error);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    const incidentIds = await Notification.distinct("incident", { recipient: req.user._id });
    const visibleIds = await visibleIncidentIds(req.user, incidentIds);
    const result = await Notification.updateMany(
      { recipient: req.user._id, incident: { $in: visibleIds }, readAt: null },
      { $set: { readAt: new Date() } },
    );
    return res.status(200).json({ status: "success", data: { updatedCount: result.modifiedCount } });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listNotifications, markAllNotificationsRead, setNotificationRead };
