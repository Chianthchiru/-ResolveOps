const Incident = require("../models/Incident");
const Notification = require("../models/Notification");
const { scopeForUser } = require("./incidentAccess");
const { getSlaStatus } = require("./incidentRules");

async function createNotification({ recipient, incident, type, message, dedupeKey }) {
  try {
    await Notification.updateOne(
      { dedupeKey },
      { $setOnInsert: { recipient, incident: incident._id, type, message, dedupeKey } },
      { upsert: true },
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
}

async function notifyParticipants({ incident, type, message, actor, eventAt }) {
  const participants = [...new Set([incident.reporter?.toString(), incident.assignedEngineer?.toString()].filter(Boolean))]
    .filter((recipient) => recipient !== actor?.toString());
  await Promise.all(participants.map((recipient) => createNotification({
    recipient,
    incident,
    type,
    message,
    dedupeKey: `${incident._id}:${type}:${eventAt.getTime()}:${recipient}`,
  })));
}

async function checkSlaNotifications(user, now = new Date()) {
  const match = {
    ...scopeForUser(user),
    status: { $nin: ["Resolved", "Closed"] },
    slaDeadline: { $lte: new Date(now.getTime() + 12 * 60 * 60 * 1000) },
  };
  const incidents = await Incident.find(match)
    .select("incidentId priority status slaDeadline reporter assignedEngineer")
    .sort({ slaDeadline: 1 })
    .limit(200)
    .lean();
  for (const incident of incidents) {
    const slaStatus = getSlaStatus(incident, now);
    if (slaStatus !== "Approaching Deadline" && slaStatus !== "Breached") continue;
    const type = slaStatus === "Breached" ? "sla_breached" : "sla_approaching";
    await createNotification({
      recipient: user._id,
      incident,
      type,
      message: slaStatus === "Breached"
        ? `${incident.incidentId} has breached its SLA deadline.`
        : `${incident.incidentId} is approaching its SLA deadline.`,
      dedupeKey: `${incident._id}:${user._id}:${type}:${incident.slaDeadline.getTime()}`,
    });
  }
}

module.exports = { checkSlaNotifications, createNotification, notifyParticipants };
