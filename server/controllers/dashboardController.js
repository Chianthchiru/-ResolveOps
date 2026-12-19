const Incident = require("../models/Incident");
const { scopeForUser } = require("../services/incidentAccess");
const { parseDateRange } = require("../services/reportFilters");
const { classifySlaRisk } = require("../services/slaRisk");

const RECENT_ACTIVITY_LIMIT = 10;
const RISK_CANDIDATE_LIMIT = 200;

async function getDashboardSummary(req, res, next) {
  try {
    const dateRange = parseDateRange(req.query);
    const match = { ...scopeForUser(req.user), ...dateRange };
    const now = new Date();
    const [totalIncidents, openIncidents, inProgressIncidents, resolvedIncidents,
      criticalIncidents, slaBreaches, resolutionStats, categories, priorities, statuses,
      activityRecords, complianceStats, trend, activeWorkload, workloadStats, riskCandidates] = await Promise.all([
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
        { $group: {
          _id: null,
          averageMs: { $avg: { $subtract: ["$resolvedAt", "$createdAt"] } },
          sampleSize: { $sum: 1 },
        } },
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
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean(),
      Incident.aggregate([
        { $match: { ...match, slaDeadline: { $type: "date" } } },
        {
          $group: {
            _id: null,
            denominator: { $sum: 1 },
            compliant: {
              $sum: {
                $cond: [
                  { $in: ["$status", ["Resolved", "Closed"]] },
                  { $cond: [{ $and: [{ $ne: ["$resolvedAt", null] }, { $lte: ["$resolvedAt", "$slaDeadline"] }] }, 1, 0] },
                  { $cond: [{ $gt: ["$slaDeadline", now] }, 1, 0] },
                ],
              },
            },
          },
        },
      ]),
      Incident.aggregate([
        { $match: { ...match, ...(Object.keys(dateRange).length ? {} : { createdAt: { $gte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) } }) } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "UTC" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      req.user.role === "Admin"
        ? Incident.countDocuments({ ...match, status: { $in: ["Open", "In Progress"] } })
        : Promise.resolve(null),
      req.user.role === "Admin"
        ? Incident.aggregate([
          { $match: { ...match, status: { $in: ["Open", "In Progress"] }, assignedEngineer: { $ne: null } } },
          { $group: { _id: "$assignedEngineer", active: { $sum: 1 }, critical: { $sum: { $cond: [{ $eq: ["$priority", "P1"] }, 1, 0] } } } },
          { $sort: { active: -1 } },
          { $limit: 100 },
          { $lookup: { from: "users", localField: "_id", foreignField: "_id", as: "engineer" } },
          { $unwind: "$engineer" },
          { $project: { engineerId: "$_id", name: "$engineer.name", active: 1, critical: 1 } },
        ])
        : Promise.resolve([]),
      Incident.find({ ...match, status: { $in: ["Open", "In Progress"] } })
        .select("incidentId title category priority status assignedEngineer slaDeadline")
        .populate("assignedEngineer", "name")
        .sort({ slaDeadline: 1 })
        .limit(RISK_CANDIDATE_LIMIT)
        .lean(),
    ]);

    const recentActivity = activityRecords
      .flatMap((incident) => incident.activity
        .filter((activity) => (!dateRange.createdAt?.$gte || new Date(activity.createdAt) >= dateRange.createdAt.$gte)
          && (!dateRange.createdAt?.$lt || new Date(activity.createdAt) < dateRange.createdAt.$lt))
        .map((activity) => ({
        incidentId: incident.incidentId,
        title: incident.title,
        type: activity.type,
        actor: activity.actor ? { id: activity.actor._id, name: activity.actor.name } : null,
        details: activity.details,
        timestamp: activity.createdAt,
        })))
      .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
      .slice(0, RECENT_ACTIVITY_LIMIT);
    const risks = riskCandidates.map((incident) => ({ ...incident, risk: classifySlaRisk(incident, now) }));
    const highRiskIncidents = risks
      .filter(({ risk }) => ["High Risk", "Breached"].includes(risk.level))
      .sort((left, right) => {
        const rank = { Breached: 0, "High Risk": 1 };
        return rank[left.risk.level] - rank[right.risk.level] || new Date(left.slaDeadline) - new Date(right.slaDeadline);
      })
      .slice(0, 10)
      .map(({ risk, ...incident }) => ({ ...incident, risk }));
    const slaDenominator = complianceStats[0]?.denominator || 0;
    const slaComplianceRate = slaDenominator
      ? Math.round((complianceStats[0].compliant / slaDenominator) * 1000) / 10
      : null;

    return res.status(200).json({
      status: "success",
      data: {
        totalIncidents,
        openIncidents,
        inProgressIncidents,
        activeIncidents: openIncidents + inProgressIncidents,
        resolvedIncidents,
        criticalIncidents,
        slaBreaches,
        averageResolutionTimeMs: resolutionStats[0]?.averageMs ?? null,
        meanTimeToResolutionMs: resolutionStats[0]?.averageMs ?? null,
        mttrSampleSize: resolutionStats[0]?.sampleSize ?? 0,
        mttrDefinition: "Average elapsed time from incident creation to resolvedAt, among incidents created in the selected range that have resolvedAt.",
        slaComplianceRate,
        slaComplianceNumerator: complianceStats[0]?.compliant ?? 0,
        slaComplianceDenominator: slaDenominator,
        slaComplianceDefinition: "Incidents created in the selected range are compliant if resolvedAt is at or before the SLA deadline, or if still active their deadline is in the future; denominator is all incidents in the range.",
        trend,
        trendDefinition: "Incidents created per UTC day; defaults to the last 30 days when no date range is selected.",
        engineerWorkload: req.user.role === "Admin" ? { activeIncidentTotal: activeWorkload, engineers: workloadStats } : null,
        highRiskIncidents,
        highRiskCandidateLimit: RISK_CANDIDATE_LIMIT,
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
