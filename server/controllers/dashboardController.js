const Incident = require("../models/Incident");
const { scopeForUser } = require("./incidentController");

const RECENT_ACTIVITY_LIMIT = 10;

async function getDashboardSummary(req, res, next) {
  try {
    const match = scopeForUser(req.user);
    const now = new Date();
    const [totalIncidents, openIncidents, inProgressIncidents, resolvedIncidents,
      criticalIncidents, slaBreaches, resolutionStats, categories, priorities, statuses,
      activityRecords] = await Promise.all([
      Incident.countDocuments(match),
      Incident.countDocuments({ ...match, status: "Open" }),
      Incident.countDocuments({ ...match, status: "In Progress" }),
      Incident.countDocuments({ ...match, status: "Resolved" }),
      Incident.countDocuments({ ...match, priority: "P1" }),
      Incident.countDocuments({
        ...match,
        status: { $nin: ["Resolved", "Closed"] },
        slaDeadline: { $lte: now },
      }),
      Incident.aggregate([
        { $match: { ...match, resolvedAt: { $ne: null } } },
        { $group: { _id: null, averageMs: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } } } },
      ]),
      Incident.aggregate([
        { $match: match },
        { $group: { _id: "$category", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Incident.aggregate([
        { $match: match },
        { $group: { _id: "$priority", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Incident.aggregate([
        { $match: match },
        { $group: { _id: "$status", count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Incident.find(match)
        .select("incidentId title activity")
        .populate("activity.actor", "name")
        .lean(),
    ]);

    const recentActivity = activityRecords
      .flatMap((incident) => incident.activity.map((activity) => ({
        incidentId: incident.incidentId,
        title: incident.title,
        type: activity.type,
        actor: activity.actor ? { id: activity.actor._id, name: activity.actor.name } : null,
        details: activity.details,
        timestamp: activity.createdAt,
      })))
      .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
      .slice(0, RECENT_ACTIVITY_LIMIT);

    return res.status(200).json({
      status: "success",
      data: {
        totalIncidents,
        openIncidents,
        inProgressIncidents,
        resolvedIncidents,
        criticalIncidents,
        slaBreaches,
        averageResolutionTimeMs: resolutionStats[0]?.averageMs ?? null,
        categoryDistribution: categories.map(({ _id, count }) => ({ category: _id, count })),
        priorityDistribution: priorities.map(({ _id, count }) => ({ priority: _id, count })),
        statusDistribution: statuses.map(({ _id, count }) => ({ status: _id, count })),
        recentActivity,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getDashboardSummary };
