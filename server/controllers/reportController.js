const Incident = require("../models/Incident");
const { scopeForUser } = require("../services/incidentAccess");
const { buildReportFilter } = require("../services/reportFilters");

const EXPORT_LIMIT = 5000;

function csvCell(value) {
  let text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
  if (/^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

async function getReportSummary(req, res, next) {
  try {
    const filter = buildReportFilter(req.user, req.query, scopeForUser);
    const [stats, priorities, categories, statuses] = await Promise.all([
      Incident.aggregate([
        { $match: { ...filter, slaDeadline: { $type: "date" } } },
        { $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $in: ["$status", ["Open", "In Progress"]] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $ne: ["$resolvedAt", null] }, 1, 0] } },
          critical: { $sum: { $cond: [{ $eq: ["$priority", "P1"] }, 1, 0] } },
          compliant: { $sum: { $cond: [
            { $in: ["$status", ["Resolved", "Closed"]] },
            { $cond: [{ $and: [{ $ne: ["$resolvedAt", null] }, { $lte: ["$resolvedAt", "$slaDeadline"] }] }, 1, 0] },
            { $cond: [{ $gt: ["$slaDeadline", new Date()] }, 1, 0] },
          ] } },
          averageResolutionMs: { $avg: { $cond: [{ $ne: ["$resolvedAt", null] }, { $subtract: ["$resolvedAt", "$createdAt"] }, null] } },
        } },
      ]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$priority", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    ]);
    const result = stats[0] || { total: 0, active: 0, resolved: 0, critical: 0, compliant: 0, averageResolutionMs: null };
    return res.status(200).json({
      status: "success",
      data: {
        total: result.total,
        active: result.active,
        resolved: result.resolved,
        critical: result.critical,
        slaCompliancePercent: result.total ? Math.round((result.compliant / result.total) * 1000) / 10 : null,
        slaComplianceNumerator: result.compliant,
        slaComplianceDenominator: result.total,
        slaComplianceDefinition: "Compliant incidents are those resolved by their SLA deadline or still active with a future deadline; denominator is all matching incidents.",
        meanTimeToResolutionMs: result.averageResolutionMs ?? null,
        mttrDefinition: "Average elapsed time from creation to resolvedAt among matching incidents with a resolvedAt value.",
        priorityDistribution: priorities.map(({ _id, count }) => ({ priority: _id, count })),
        categoryDistribution: categories.map(({ _id, count }) => ({ category: _id, count })),
        statusDistribution: statuses.map(({ _id, count }) => ({ status: _id, count })),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function exportIncidentsCsv(req, res, next) {
  try {
    const filter = buildReportFilter(req.user, req.query, scopeForUser);
    const [incidents, total] = await Promise.all([
      Incident.find(filter)
        .select("incidentId title description category impact urgency priority status reporter assignedEngineer createdAt updatedAt slaDeadline resolutionNotes")
        .populate("reporter", "name")
        .populate("assignedEngineer", "name")
        .sort({ createdAt: -1 })
        .limit(EXPORT_LIMIT)
        .lean(),
      Incident.countDocuments(filter),
    ]);
    const columns = [
      "incidentId", "title", "description", "category", "impact", "urgency", "priority",
      "status", "reporter", "assignedEngineer", "createdAt", "updatedAt", "slaDeadline", "resolutionNotes",
    ];
    const rows = incidents.map((incident) => [
      incident.incidentId,
      incident.title,
      incident.description,
      incident.category,
      incident.impact,
      incident.urgency,
      incident.priority,
      incident.status,
      incident.reporter?.name,
      incident.assignedEngineer?.name,
      incident.createdAt,
      incident.updatedAt,
      incident.slaDeadline,
      incident.resolutionNotes,
    ]);
    const csv = [columns, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="resolveops-incidents.csv"',
      "X-Export-Total": String(total),
      "X-Export-Limit": String(EXPORT_LIMIT),
      "X-Export-Truncated": total > EXPORT_LIMIT ? "true" : "false",
    });
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
}

async function exportSummaryCsv(req, res, next) {
  try {
    const filter = buildReportFilter(req.user, req.query, scopeForUser);
    const [stats, priorities, categories, statuses] = await Promise.all([
      Incident.aggregate([
        { $match: { ...filter, slaDeadline: { $type: "date" } } },
        { $group: {
          _id: null,
          total: { $sum: 1 },
          active: { $sum: { $cond: [{ $in: ["$status", ["Open", "In Progress"]] }, 1, 0] } },
          resolved: { $sum: { $cond: [{ $ne: ["$resolvedAt", null] }, 1, 0] } },
          critical: { $sum: { $cond: [{ $eq: ["$priority", "P1"] }, 1, 0] } },
          compliant: { $sum: { $cond: [
            { $in: ["$status", ["Resolved", "Closed"]] },
            { $cond: [{ $and: [{ $ne: ["$resolvedAt", null] }, { $lte: ["$resolvedAt", "$slaDeadline"] }] }, 1, 0] },
            { $cond: [{ $gt: ["$slaDeadline", new Date()] }, 1, 0] },
          ] } },
          averageResolutionMs: { $avg: { $cond: [{ $ne: ["$resolvedAt", null] }, { $subtract: ["$resolvedAt", "$createdAt"] }, null] } },
          mttrSampleSize: { $sum: { $cond: [{ $ne: ["$resolvedAt", null] }, 1, 0] } },
        } },
      ]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$priority", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Incident.aggregate([{ $match: filter }, { $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
    ]);
    const data = stats[0] || { total: 0, active: 0, resolved: 0, critical: 0, compliant: 0, averageResolutionMs: null, mttrSampleSize: 0 };
    const rows = [
      ["metric", "value"],
      ["total_incidents", data.total],
      ["active_incidents", data.active],
      ["resolved_incidents", data.resolved],
      ["critical_incidents", data.critical],
      ["sla_compliance_percent", data.total ? Math.round((data.compliant / data.total) * 1000) / 10 : ""],
      ["sla_compliance_numerator", data.compliant],
      ["sla_compliance_denominator", data.total],
      ["mean_time_to_resolution_ms", data.averageResolutionMs ?? ""],
      ["mttr_sample_size", data.mttrSampleSize],
      ...priorities.map(({ _id, count }) => [`priority_${_id}`, count]),
      ...categories.map(({ _id, count }) => [`category_${_id}`, count]),
      ...statuses.map(({ _id, count }) => [`status_${_id.replace(/\s+/g, "_")}`, count]),
    ];
    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    res.set({
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="resolveops-operational-statistics.csv"',
    });
    return res.status(200).send(csv);
  } catch (error) {
    return next(error);
  }
}

module.exports = { exportIncidentsCsv, exportSummaryCsv, getReportSummary, csvCell, EXPORT_LIMIT };
