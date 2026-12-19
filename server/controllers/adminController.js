const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const User = require("../models/User");
const { recommendEngineers } = require("../services/engineerRecommendations");

const SPECIALIZATIONS = [
  "Hardware", "Endpoint Support", "Software", "Applications", "Network",
  "Security", "Database", "Access Management", "Identity and Access",
];
const ACTIVE_STATUSES = ["Open", "In Progress"];
const CATEGORIES = ["Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other"];

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireAdmin(req) {
  if (req.user.role !== "Admin") throw httpError(403, "Insufficient permissions");
}

async function listEngineers(req, res, next) {
  try {
    requireAdmin(req);
    const engineers = await User.find({ role: "IT Support Engineer" })
      .select("name email role specializations")
      .sort({ name: 1 })
      .lean();
    const workload = engineers.length
      ? await Incident.aggregate([
        { $match: { assignedEngineer: { $in: engineers.map((engineer) => engineer._id) }, status: { $in: ACTIVE_STATUSES } } },
        { $group: { _id: "$assignedEngineer", active: { $sum: 1 }, critical: { $sum: { $cond: [{ $eq: ["$priority", "P1"] }, 1, 0] } } } },
      ])
      : [];
    const workloadByEngineer = new Map(workload.map((row) => [row._id.toString(), row]));
    const data = engineers.map((engineer) => {
      const current = workloadByEngineer.get(engineer._id.toString());
      return {
        ...engineer,
        specializations: Array.isArray(engineer.specializations) ? engineer.specializations : [],
        activeWorkload: current?.active || 0,
        criticalWorkload: current?.critical || 0,
      };
    });
    return res.status(200).json({ status: "success", data: { engineers: data } });
  } catch (error) {
    return next(error);
  }
}

async function updateEngineerSpecializations(req, res, next) {
  try {
    requireAdmin(req);
    if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, "Invalid engineer ID");
    const keys = Object.keys(req.body || {});
    if (keys.length !== 1 || keys[0] !== "specializations" || !Array.isArray(req.body.specializations)
      || req.body.specializations.length > SPECIALIZATIONS.length
      || req.body.specializations.some((value) => !SPECIALIZATIONS.includes(value))
      || new Set(req.body.specializations).size !== req.body.specializations.length) {
      throw httpError(400, "Provide a unique list of supported specializations");
    }
    const engineer = await User.findOneAndUpdate(
      { _id: req.params.id, role: "IT Support Engineer" },
      { $set: { specializations: req.body.specializations } },
      { returnDocument: "after", runValidators: true },
    ).select("name email role specializations");
    if (!engineer) throw httpError(404, "Engineer not found");
    return res.status(200).json({ status: "success", data: { engineer } });
  } catch (error) {
    return next(error);
  }
}

async function getAssignmentRecommendations(req, res, next) {
  try {
    requireAdmin(req);
    if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, "Invalid incident ID");
    const incident = await Incident.findById(req.params.id).select("category");
    if (!incident) throw httpError(404, "Incident not found");
    const engineers = await User.find({ role: "IT Support Engineer" })
      .select("name email specializations")
      .lean();
    if (!engineers.length) {
      return res.status(200).json({ status: "success", data: { recommendations: [], message: "No eligible engineers are available." } });
    }
    const engineerIds = engineers.map((engineer) => engineer._id);
    const [workloadRows, historyRows] = await Promise.all([
      Incident.aggregate([
        { $match: { assignedEngineer: { $in: engineerIds }, status: { $in: ACTIVE_STATUSES } } },
        { $group: { _id: "$assignedEngineer", active: { $sum: 1 }, critical: { $sum: { $cond: [{ $eq: ["$priority", "P1"] }, 1, 0] } } } },
      ]),
      Incident.aggregate([
        { $match: { assignedEngineer: { $in: engineerIds }, status: "Resolved", category: incident.category } },
        { $group: { _id: "$assignedEngineer", count: { $sum: 1 } } },
      ]),
    ]);
    const workloads = new Map(workloadRows.map((row) => [row._id.toString(), { active: row.active, critical: row.critical }]));
    const resolutionHistory = new Map(historyRows.map((row) => [row._id.toString(), row.count]));
    const recommendations = recommendEngineers({ engineers, workloads, resolutionHistory, category: incident.category });
    return res.status(200).json({ status: "success", data: { recommendations } });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getAssignmentRecommendations,
  listEngineers,
  updateEngineerSpecializations,
  SPECIALIZATIONS,
  CATEGORIES,
};
