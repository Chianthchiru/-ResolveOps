const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const User = require("../models/User");
const {
  calculatePriority,
  calculateSlaDeadline,
  getSlaStatus,
} = require("../services/incidentRules");
const { scopeForUser } = require("../services/incidentAccess");
const { notifyParticipants } = require("../services/notifications");

const INCIDENT_FIELDS = ["title", "description", "category", "impact", "urgency"];
const STATUSES = ["Open", "In Progress", "Resolved", "Closed"];
const SORT_FIELDS = ["createdAt", "updatedAt", "priority", "status", "slaDeadline", "title"];
const CATEGORIES = [
  "Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other",
];
const LEVELS = ["Low", "Medium", "High"];

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function ensureKeys(body, allowed) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw httpError(400, "Request body must be an object");
  }
  const unexpected = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unexpected.length) {
    throw httpError(400, `Unsupported field: ${unexpected[0]}`);
  }
}

function ensureObjectId(id, field = "incident ID") {
  if (!mongoose.isObjectIdOrHexString(id)) throw httpError(400, `Invalid ${field}`);
}

async function findVisibleIncident(req) {
  ensureObjectId(req.params.id);
  const incident = await Incident.findById(req.params.id);
  if (!incident) throw httpError(404, "Incident not found");
  if (req.user.role === "Admin") return incident;
  const expected = req.user.role === "Reporter" ? incident.reporter : incident.assignedEngineer;
  if (!expected || expected.toString() !== req.user.id) {
    throw httpError(404, "Incident not found");
  }
  return incident;
}

function addActivity(incident, type, actor, details = "") {
  incident.activity.push({ type, actor: actor._id, details });
}

function validateIncidentData(body, { creating = false, admin = false } = {}) {
  const allowed = creating || admin ? INCIDENT_FIELDS : ["title", "description"];
  ensureKeys(body, allowed);
  if (creating && typeof body.title !== "string") throw httpError(400, "Title is required");
  if (creating && typeof body.description !== "string") throw httpError(400, "Description is required");
  if (body.title !== undefined && (typeof body.title !== "string" || body.title.trim().length < 3 || body.title.trim().length > 200)) {
    throw httpError(400, "Title must be between 3 and 200 characters");
  }
  if (body.description !== undefined && (typeof body.description !== "string" || body.description.trim().length < 1 || body.description.trim().length > 10000)) {
    throw httpError(400, "Description must be between 1 and 10000 characters");
  }
  if (creating && !CATEGORIES.includes(body.category)) throw httpError(400, "Invalid incident category");
  if (body.category !== undefined && !CATEGORIES.includes(body.category)) throw httpError(400, "Invalid incident category");
  for (const field of ["impact", "urgency"]) {
    if ((creating || body[field] !== undefined) && !LEVELS.includes(body[field])) {
      throw httpError(400, `Invalid ${field}`);
    }
  }
}

function serializeIncident(incident, now = new Date()) {
  const result = incident.toObject ? incident.toObject() : incident;
  result.slaStatus = getSlaStatus({
    priority: result.priority,
    slaDeadline: result.slaDeadline,
    status: result.status,
  }, now);
  return result;
}

async function createIncident(req, res, next) {
  try {
    validateIncidentData(req.body, { creating: true });
    const incident = new Incident({
      ...req.body,
      reporter: req.user._id,
      priority: calculatePriority(req.body.impact, req.body.urgency),
    });
    addActivity(incident, "created", req.user, "Incident created");
    await incident.save();
    return res.status(201).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

async function listIncidents(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 20);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw httpError(400, "Page must be positive and limit must be between 1 and 100");
    }

    const filter = scopeForUser(req.user);
    const exactFilters = ["status", "category", "priority", "impact", "urgency", "reporter", "assignedEngineer"];
    for (const key of exactFilters) {
      if (req.query[key] === undefined) continue;
      if (["reporter", "assignedEngineer"].includes(key)) ensureObjectId(req.query[key], key);
      if (key === "status" && !STATUSES.includes(req.query[key])) throw httpError(400, "Invalid status filter");
      if (key === "category" && !CATEGORIES.includes(req.query[key])) throw httpError(400, "Invalid category filter");
      if (key === "priority" && !["P1", "P2", "P3", "P4"].includes(req.query[key])) throw httpError(400, "Invalid priority filter");
      if (["impact", "urgency"].includes(key) && !LEVELS.includes(req.query[key])) throw httpError(400, `Invalid ${key} filter`);
      if (key === "reporter" || key === "assignedEngineer") {
        if (req.user.role !== "Admin" && req.query[key] !== req.user.id) {
          throw httpError(403, "Cannot filter incidents belonging to another user");
        }
      }
      filter[key] = req.query[key];
    }
    if (typeof req.query.search === "string" && req.query.search.trim()) {
      const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 100);
      filter.$or = [
        { incidentId: { $regex: escaped, $options: "i" } },
        { title: { $regex: escaped, $options: "i" } },
        { description: { $regex: escaped, $options: "i" } },
      ];
    }

    const sortField = req.query.sort || "createdAt";
    const sortDirection = req.query.order || "desc";
    if (!SORT_FIELDS.includes(sortField) || !["asc", "desc"].includes(sortDirection)) {
      throw httpError(400, "Invalid sorting options");
    }
    const sort = { [sortField]: sortDirection === "asc" ? 1 : -1 };
    const [incidents, total] = await Promise.all([
      Incident.find(filter)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(limit)
        .populate("reporter", "name email role")
        .populate("assignedEngineer", "name email role")
        .populate("comments.author", "name email role"),
      Incident.countDocuments(filter),
    ]);
    return res.status(200).json({
      status: "success",
      data: {
        incidents: incidents.map((incident) => serializeIncident(incident)),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function getIncident(req, res, next) {
  try {
    const incident = await findVisibleIncident(req);
    await incident.populate([
      { path: "reporter", select: "name email role" },
      { path: "assignedEngineer", select: "name email role" },
      { path: "comments.author", select: "name email role" },
      { path: "activity.actor", select: "name email role" },
    ]);
    return res.status(200).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

async function updateIncident(req, res, next) {
  try {
    const isAdmin = req.user.role === "Admin";
    if (!isAdmin && req.user.role !== "IT Support Engineer") {
      throw httpError(403, "Insufficient permissions");
    }
    validateIncidentData(req.body, { admin: isAdmin });
    const incident = await findVisibleIncident(req);
    const oldPriority = incident.priority;
    for (const field of Object.keys(req.body)) incident[field] = req.body[field];
    if (oldPriority !== calculatePriority(incident.impact, incident.urgency)) {
      addActivity(incident, "priority_changed", req.user, `${oldPriority} to ${calculatePriority(incident.impact, incident.urgency)}`);
    }
    await incident.save();
    return res.status(200).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

async function deleteIncident(req, res, next) {
  try {
    if (req.user.role !== "Admin") throw httpError(403, "Insufficient permissions");
    ensureObjectId(req.params.id);
    const incident = await Incident.findByIdAndDelete(req.params.id);
    if (!incident) throw httpError(404, "Incident not found");
    return res.status(200).json({ status: "success", data: { incidentId: incident.incidentId } });
  } catch (error) {
    return next(error);
  }
}

async function assignIncident(req, res, next) {
  try {
    if (req.user.role !== "Admin") throw httpError(403, "Insufficient permissions");
    ensureKeys(req.body, ["assignedEngineer"]);
    ensureObjectId(req.body.assignedEngineer, "assigned engineer ID");
    const engineer = await User.findById(req.body.assignedEngineer);
    if (!engineer || engineer.role !== "IT Support Engineer") {
      throw httpError(400, "Assigned user must be an IT Support Engineer");
    }
    const incident = await findVisibleIncident(req);
    incident.assignedEngineer = engineer._id;
    addActivity(incident, "assigned", req.user, `Assigned to ${engineer.name}`);
    await incident.save();
    await notifyParticipants({
      incident,
      type: "assignment",
      message: `${incident.incidentId} was assigned to ${engineer.name}.`,
      actor: req.user._id,
      eventAt: incident.activity[incident.activity.length - 1].createdAt,
    });
    return res.status(200).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

async function changeIncidentStatus(req, res, next) {
  try {
    ensureKeys(req.body, ["status", "resolutionNotes"]);
    if (!STATUSES.includes(req.body.status)) throw httpError(400, "Invalid incident status");
    const incident = await findVisibleIncident(req);
    if (req.user.role !== "Admin" && req.user.role !== "IT Support Engineer") {
      throw httpError(403, "Insufficient permissions");
    }
    const previousStatus = incident.status;
    if (req.body.status === "Resolved" && (typeof req.body.resolutionNotes !== "string" || !req.body.resolutionNotes.trim())) {
      throw httpError(400, "Resolution notes are required when resolving an incident");
    }
    if (req.body.resolutionNotes !== undefined) {
      if (typeof req.body.resolutionNotes !== "string" || req.body.resolutionNotes.length > 5000) {
        throw httpError(400, "Resolution notes must be at most 5000 characters");
      }
      incident.resolutionNotes = req.body.resolutionNotes.trim();
    }
    incident.status = req.body.status;
    if (previousStatus !== incident.status) {
      addActivity(incident, "status_changed", req.user, `${previousStatus} to ${incident.status}`);
      if (incident.status === "Resolved") addActivity(incident, "resolved", req.user, "Incident resolved");
      if ((previousStatus === "Resolved" || previousStatus === "Closed")
        && incident.status !== "Resolved" && incident.status !== "Closed") {
        incident.resolvedAt = null;
        incident.slaDeadline = calculateSlaDeadline(incident.priority);
      }
    }
    await incident.save();
    if (previousStatus !== incident.status) {
      await notifyParticipants({
        incident,
        type: "status",
        message: `${incident.incidentId} status changed from ${previousStatus} to ${incident.status}.`,
        actor: req.user._id,
        eventAt: incident.activity[incident.activity.length - 1].createdAt,
      });
    }
    return res.status(200).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

async function addComment(req, res, next) {
  try {
    ensureKeys(req.body, ["body"]);
    if (typeof req.body.body !== "string" || req.body.body.trim().length < 1 || req.body.body.trim().length > 5000) {
      throw httpError(400, "Comment must be between 1 and 5000 characters");
    }
    const incident = await findVisibleIncident(req);
    incident.comments.push({ author: req.user._id, body: req.body.body.trim() });
    addActivity(incident, "commented", req.user, "Comment added");
    await incident.save();
    await notifyParticipants({
      incident,
      type: "comment",
      message: `A new comment was added to ${incident.incidentId}.`,
      actor: req.user._id,
      eventAt: incident.activity[incident.activity.length - 1].createdAt,
    });
    return res.status(201).json({ status: "success", data: { incident: serializeIncident(incident) } });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  addComment,
  assignIncident,
  changeIncidentStatus,
  createIncident,
  deleteIncident,
  getIncident,
  listIncidents,
  serializeIncident,
  scopeForUser,
  updateIncident,
};
