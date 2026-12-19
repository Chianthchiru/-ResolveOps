const { SLA_HOURS } = require("./incidentRules");

const RISK_THRESHOLDS = Object.freeze({ high: 85, attention: 60 });

function classifySlaRisk(incident, now = new Date()) {
  const deadline = incident.slaDeadline instanceof Date ? incident.slaDeadline : new Date(incident.slaDeadline);
  if (Number.isNaN(deadline.getTime()) || !SLA_HOURS[incident.priority]) {
    throw new TypeError("Incident must include a valid SLA deadline and priority");
  }
  if (["Resolved", "Closed"].includes(incident.status)) {
    return { level: "Excluded", score: null, reasons: ["Resolved and closed incidents are not active SLA risks."], action: "No action required." };
  }

  const durationMs = SLA_HOURS[incident.priority] * 60 * 60 * 1000;
  const remainingMs = deadline.getTime() - now.getTime();
  const consumedPercent = Math.max(0, Math.min(100, ((durationMs - remainingMs) / durationMs) * 100));
  const reasons = [`${Math.round(consumedPercent)}% of the ${SLA_HOURS[incident.priority]}-hour ${incident.priority} SLA duration consumed.`];
  if (remainingMs <= 0) {
    return {
      level: "Breached",
      score: 100,
      consumedPercent: Math.round(consumedPercent),
      remainingMs,
      reasons: ["The authoritative SLA deadline has passed.", ...reasons],
      action: "Escalate immediately and update the incident with recovery progress.",
    };
  }

  let score = consumedPercent;
  if (incident.priority === "P1") {
    score += 10;
    reasons.push("P1 critical priority adds 10 risk points.");
  } else if (incident.priority === "P2") {
    score += 5;
    reasons.push("P2 high priority adds 5 risk points.");
  }
  if (!incident.assignedEngineer) {
    score += 10;
    reasons.push("Incident is unassigned (+10 risk points).");
  }
  if (incident.status === "Open") {
    score += 5;
    reasons.push("Incident is still Open (+5 risk points).");
  } else if (incident.status === "In Progress") {
    reasons.push("Incident is In Progress.");
  }
  score = Math.min(100, Math.round(score));

  let level;
  let action;
  if (score >= RISK_THRESHOLDS.high) {
    level = "High Risk";
    action = incident.assignedEngineer
      ? "Escalate to the incident owner and agree an immediate mitigation."
      : "Assign an engineer immediately and escalate the incident.";
  } else if (score >= RISK_THRESHOLDS.attention) {
    level = "Attention Required";
    action = incident.assignedEngineer
      ? "Review progress with the assigned engineer and document the next update."
      : "Assign an eligible engineer and confirm the response plan.";
  } else {
    level = "On Track";
    action = "Continue monitoring against the current SLA deadline.";
  }
  return { level, score, consumedPercent: Math.round(consumedPercent), remainingMs, reasons, action };
}

module.exports = { RISK_THRESHOLDS, classifySlaRisk };
