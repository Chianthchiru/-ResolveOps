const Incident = require("../models/Incident");
const { scopeForUser } = require("../services/incidentAccess");
const { classifySlaRisk } = require("../services/slaRisk");

const ACTIVE_STATUSES = ["Open", "In Progress"];
const MAX_LIMIT = 200;

async function listSlaRisks(req, res, next) {
  try {
    const page = Number(req.query.page || 1);
    const limit = Number(req.query.limit || 100);
    if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      const error = new Error("Page must be positive and limit must be between 1 and 200");
      error.status = 400;
      throw error;
    }
    const filter = { ...scopeForUser(req.user), status: { $in: ACTIVE_STATUSES } };
    const [incidents, total] = await Promise.all([
      Incident.find(filter)
        .select("incidentId title category priority status assignedEngineer slaDeadline createdAt updatedAt")
        .populate("assignedEngineer", "name")
        .sort({ slaDeadline: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Incident.countDocuments(filter),
    ]);
    const now = new Date();
    return res.status(200).json({
      status: "success",
      data: {
        incidents: incidents.map((incident) => ({ ...incident, risk: classifySlaRisk(incident, now) })),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
        calculation: "Deterministic risk points: consumed SLA percentage + 10 for P1 or 5 for P2 + 10 if unassigned + 5 if Open. Breached when the authoritative deadline passes; High Risk at 85+, Attention Required at 60+, otherwise On Track.",
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { listSlaRisks };
