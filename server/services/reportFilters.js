function parseDateRange(query) {
  const { from, to } = query;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if ((from !== undefined && !datePattern.test(from)) || (to !== undefined && !datePattern.test(to))) {
    const error = new Error("Dates must use YYYY-MM-DD format");
    error.status = 400;
    throw error;
  }
  const start = from ? new Date(`${from}T00:00:00.000Z`) : null;
  const end = to ? new Date(`${to}T00:00:00.000Z`) : null;
  if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))
    || (from && start.toISOString().slice(0, 10) !== from)
    || (to && end.toISOString().slice(0, 10) !== to)) {
    const error = new Error("Invalid date range");
    error.status = 400;
    throw error;
  }
  if (start && end && (start > end || end.getTime() - start.getTime() > 365 * 24 * 60 * 60 * 1000)) {
    const error = new Error("Date range must be ordered and no longer than 366 days");
    error.status = 400;
    throw error;
  }
  const createdAt = {};
  if (start) createdAt.$gte = start;
  if (end) createdAt.$lt = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  return Object.keys(createdAt).length ? { createdAt } : {};
}

function buildReportFilter(user, query, scopeForUser) {
  const allowedFields = new Set(["from", "to", "status", "category", "priority"]);
  const unexpected = Object.keys(query).find((field) => !allowedFields.has(field));
  if (unexpected) {
    const error = new Error(`Unsupported report filter: ${unexpected}`);
    error.status = 400;
    throw error;
  }
  const filter = { ...scopeForUser(user), ...parseDateRange(query) };
  const allowed = {
    status: ["Open", "In Progress", "Resolved", "Closed"],
    category: ["Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other"],
    priority: ["P1", "P2", "P3", "P4"],
  };
  for (const [field, values] of Object.entries(allowed)) {
    if (query[field] === undefined || query[field] === "") continue;
    if (!values.includes(query[field])) {
      const error = new Error(`Invalid ${field} filter`);
      error.status = 400;
      throw error;
    }
    filter[field] = query[field];
  }
  return filter;
}

module.exports = { buildReportFilter, parseDateRange };
