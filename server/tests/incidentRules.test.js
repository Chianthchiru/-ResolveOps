const assert = require("node:assert/strict");
const { test } = require("node:test");
const {
  calculatePriority,
  calculateSlaDeadline,
  getSlaStatus,
} = require("../services/incidentRules");
const Incident = require("../models/Incident");

test("calculates every priority from the documented impact and urgency matrix", () => {
  const cases = [
    ["High", "Low", "P3"], ["High", "Medium", "P2"], ["High", "High", "P1"],
    ["Medium", "Low", "P4"], ["Medium", "Medium", "P3"], ["Medium", "High", "P2"],
    ["Low", "Low", "P4"], ["Low", "Medium", "P4"], ["Low", "High", "P3"],
  ];
  for (const [impact, urgency, expected] of cases) {
    assert.equal(calculatePriority(impact, urgency), expected);
  }
  assert.throws(() => calculatePriority("Critical", "High"), TypeError);
});

test("calculates SLA deadlines and statuses including approaching, breached, and resolved", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(calculateSlaDeadline("P1", now).getTime() - now.getTime(), 4 * 60 * 60 * 1000);
  assert.equal(calculateSlaDeadline("P2", now).getTime() - now.getTime(), 8 * 60 * 60 * 1000);
  assert.equal(calculateSlaDeadline("P3", now).getTime() - now.getTime(), 24 * 60 * 60 * 1000);
  assert.equal(calculateSlaDeadline("P4", now).getTime() - now.getTime(), 48 * 60 * 60 * 1000);
  assert.throws(() => calculateSlaDeadline("P5", now), TypeError);

  const deadline = calculateSlaDeadline("P1", now);
  assert.equal(getSlaStatus({ priority: "P1", slaDeadline: deadline, status: "Open" }, now), "Within SLA");
  assert.equal(
    getSlaStatus({ priority: "P1", slaDeadline: deadline, status: "Open" }, new Date(deadline.getTime() - 60 * 60 * 1000)),
    "Approaching Deadline",
  );
  assert.equal(
    getSlaStatus({ priority: "P1", slaDeadline: deadline, status: "Open" }, deadline),
    "Breached",
  );
  assert.equal(
    getSlaStatus({ priority: "P1", slaDeadline: now, status: "Resolved" }, now),
    "Resolved",
  );
});

test("incident model derives priority and protects its identity and reporter fields", () => {
  assert.equal(Incident.schema.path("incidentId").options.immutable, true);
  assert.equal(Incident.schema.path("reporter").options.immutable, true);
  assert.equal(Incident.schema.path("priority").options.required, true);
  assert.equal(Incident.schema.path("activity").schema.path("actor").options.ref, "User");
});
