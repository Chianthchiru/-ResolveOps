const mongoose = require("mongoose");
const {
  calculatePriority,
  calculateSlaDeadline,
} = require("../services/incidentRules");

const incidentCounterSchema = new mongoose.Schema({
  _id: { type: String, required: true },
  sequence: { type: Number, default: 0 },
});

const IncidentCounter = mongoose.models.IncidentCounter
  || mongoose.model("IncidentCounter", incidentCounterSchema);

const commentSchema = new mongoose.Schema({
  author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 5000 },
}, { timestamps: true });

const activitySchema = new mongoose.Schema({
  type: {
    type: String,
    enum: ["created", "assigned", "status_changed", "commented", "priority_changed", "resolved"],
    required: true,
  },
  actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  details: { type: String, trim: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now, required: true },
}, { _id: false });

const incidentSchema = new mongoose.Schema({
  incidentId: {
    type: String,
    unique: true,
    immutable: true,
    index: true,
  },
  title: { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
  description: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
  category: {
    type: String,
    enum: ["Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other"],
    required: true,
  },
  impact: { type: String, enum: ["Low", "Medium", "High"], required: true },
  urgency: { type: String, enum: ["Low", "Medium", "High"], required: true },
  priority: { type: String, enum: ["P1", "P2", "P3", "P4"], required: true },
  status: {
    type: String,
    enum: ["Open", "In Progress", "Resolved", "Closed"],
    default: "Open",
    required: true,
  },
  reporter: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  assignedEngineer: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  comments: { type: [commentSchema], default: [] },
  resolutionNotes: { type: String, trim: true, maxlength: 5000, default: "" },
  slaDeadline: { type: Date, required: true },
  activity: { type: [activitySchema], default: [] },
  resolvedAt: { type: Date, default: null },
}, { timestamps: true });

incidentSchema.pre("validate", async function applyIncidentRules() {
  if (!this.incidentId) {
    const year = new Date().getUTCFullYear();
    const counter = await IncidentCounter.findByIdAndUpdate(
      `INC-${year}`,
      { $inc: { sequence: 1 } },
      { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
    );
    this.incidentId = `INC-${year}-${String(counter.sequence).padStart(6, "0")}`;
  }

  this.priority = calculatePriority(this.impact, this.urgency);

  if (this.isNew || (this.isModified("priority") && !["Resolved", "Closed"].includes(this.status))) {
    this.slaDeadline = calculateSlaDeadline(this.priority);
  } else if (this.isModified("status")) {
    if (this.status === "Resolved" || this.status === "Closed") {
      this.resolvedAt = this.resolvedAt || new Date();
    } else if (this.resolvedAt) {
      this.resolvedAt = null;
      this.slaDeadline = calculateSlaDeadline(this.priority);
    }
  }
});

module.exports = mongoose.models.Incident || mongoose.model("Incident", incidentSchema);
