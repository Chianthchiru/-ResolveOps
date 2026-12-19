const mongoose = require("mongoose");

const knowledgeArticleSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, minlength: 5, maxlength: 160 },
  category: {
    type: String,
    enum: ["Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other"],
    required: true,
  },
  problemDescription: { type: String, required: true, trim: true, minlength: 10, maxlength: 5000 },
  troubleshooting: { type: String, required: true, trim: true, minlength: 10, maxlength: 10000 },
  resolution: { type: String, required: true, trim: true, minlength: 5, maxlength: 5000 },
  keywords: { type: [{ type: String, trim: true, maxlength: 50 }], default: [] },
  sourceIncident: { type: mongoose.Schema.Types.ObjectId, ref: "Incident", required: true, immutable: true },
  status: { type: String, enum: ["Draft", "In Review", "Published"], default: "Draft", required: true },
  author: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
  reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  publishedAt: { type: Date, default: null },
}, { timestamps: true });

knowledgeArticleSchema.index({ status: 1, category: 1, updatedAt: -1 });

module.exports = mongoose.models.KnowledgeArticle || mongoose.model("KnowledgeArticle", knowledgeArticleSchema);
