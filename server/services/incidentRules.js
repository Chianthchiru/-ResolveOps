const PRIORITY_MATRIX = Object.freeze({
  High: Object.freeze({ Low: "P3", Medium: "P2", High: "P1" }),
  Medium: Object.freeze({ Low: "P4", Medium: "P3", High: "P2" }),
  Low: Object.freeze({ Low: "P4", Medium: "P4", High: "P3" }),
});

const SLA_HOURS = Object.freeze({
  P1: 4,
  P2: 8,
  P3: 24,
  P4: 48,
});

const APPROACHING_THRESHOLD = 0.25;

function calculatePriority(impact, urgency) {
  const priority = PRIORITY_MATRIX[impact]?.[urgency];
  if (!priority) {
    throw new TypeError("Impact and urgency must be Low, Medium, or High");
  }
  return priority;
}

function calculateSlaDeadline(priority, from = new Date()) {
  const hours = SLA_HOURS[priority];
  if (!hours) {
    throw new TypeError("Priority must be P1, P2, P3, or P4");
  }
  return new Date(from.getTime() + hours * 60 * 60 * 1000);
}

function getSlaStatus({ priority, slaDeadline, status }, now = new Date()) {
  if (status === "Resolved" || status === "Closed") return "Resolved";
  if (!SLA_HOURS[priority]) throw new TypeError("Priority must be P1, P2, P3, or P4");
  if (!(slaDeadline instanceof Date) || Number.isNaN(slaDeadline.getTime())) {
    throw new TypeError("A valid SLA deadline is required");
  }
  if (slaDeadline.getTime() <= now.getTime()) return "Breached";

  const remaining = slaDeadline.getTime() - now.getTime();
  const threshold = SLA_HOURS[priority] * 60 * 60 * 1000 * APPROACHING_THRESHOLD;
  return remaining <= threshold ? "Approaching Deadline" : "Within SLA";
}

module.exports = {
  APPROACHING_THRESHOLD,
  PRIORITY_MATRIX,
  SLA_HOURS,
  calculatePriority,
  calculateSlaDeadline,
  getSlaStatus,
};
