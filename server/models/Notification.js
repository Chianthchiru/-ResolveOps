const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema({
  recipient: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  incident: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", required: true },
  type: { type: String, enum: ["assignment", "comment", "status", "sla_approaching", "sla_breached"], required: true },
  message: { type: String, required: true, trim: true, maxlength: 300 },
  dedupeKey: { type: String, required: true, unique: true, maxlength: 300 },
  readAt: { type: Date, default: null },
}, { timestamps: true });

notificationSchema.index({ recipient: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, readAt: 1 });

module.exports = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
