const mongoose = require("mongoose");
const Incident = require("../models/Incident");
const KnowledgeArticle = require("../models/KnowledgeArticle");
const { scopeForUser } = require("../services/incidentAccess");
const { similarityScores } = require("../services/incidentIntelligence");

const CATEGORIES = ["Hardware", "Software", "Network", "Security", "Database", "Access Management", "Other"];
const ARTICLE_FIELDS = ["title", "category", "problemDescription", "troubleshooting", "resolution", "keywords", "sourceIncident"];
const MAX_CANDIDATES = 100;
const MAX_RECOMMENDATIONS = 5;
const SENSITIVE_PATTERNS = [
  /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i,
  /\b(?:password|passwd|secret|api[_ -]?key|access[_ -]?token|client[_ -]?secret|private[_ -]?key|aws_secret_access_key|aws_access_key_id)\s*[:=]\s*\S+/i,
  /\b\d{3}-\d{2}-\d{4}\b/,
  /\b(?:\+?\d[\d\s().-]{8,}\d)\b/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bglpat-[A-Za-z0-9_-]{20,}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
  /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/-]{20,}/i,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql):\/\/[^/\s:]+:[^@\s]+@/i,
];

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function requireAuthorRole(user) {
  if (!["Admin", "IT Support Engineer"].includes(user.role)) throw httpError(403, "Only administrators and engineers may author knowledge articles");
}

function containsSensitiveContent(content) {
  const combined = [
    content.title,
    content.problemDescription,
    content.troubleshooting,
    content.resolution,
    ...(Array.isArray(content.keywords) ? content.keywords : []),
  ].join("\n");
  return SENSITIVE_PATTERNS.some((pattern) => pattern.test(combined));
}

function validateContent(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw httpError(400, "Article content must be an object");
  }
  const unexpected = Object.keys(body || {}).filter((key) => !ARTICLE_FIELDS.includes(key));
  if (unexpected.length) throw httpError(400, `Unsupported field: ${unexpected[0]}`);
  if (typeof body.title !== "string" || body.title.trim().length < 5 || body.title.length > 160) throw httpError(400, "Article title must be between 5 and 160 characters");
  if (!CATEGORIES.includes(body.category)) throw httpError(400, "Invalid article category");
  for (const [field, minimum, maximum] of [["problemDescription", 10, 5000], ["troubleshooting", 10, 10000], ["resolution", 5, 5000]]) {
    if (typeof body[field] !== "string" || body[field].trim().length < minimum || body[field].length > maximum) {
      throw httpError(400, `${field} must be between ${minimum} and ${maximum} characters`);
    }
  }
  if (!Array.isArray(body.keywords) || body.keywords.length > 20
    || body.keywords.some((keyword) => typeof keyword !== "string" || keyword.trim().length < 1 || keyword.length > 50)) {
    throw httpError(400, "Provide at most 20 keywords of 1 to 50 characters");
  }
  if (!mongoose.isObjectIdOrHexString(body.sourceIncident)) throw httpError(400, "A valid resolved source incident is required");

  if (containsSensitiveContent(body)) {
    throw httpError(400, "Article content appears to include personal information or credentials. Remove it before saving.");
  }
  return {
    ...body,
    title: body.title.trim(),
    problemDescription: body.problemDescription.trim(),
    troubleshooting: body.troubleshooting.trim(),
    resolution: body.resolution.trim(),
    keywords: [...new Set(body.keywords.map((keyword) => keyword.trim().toLowerCase()))],
  };
}

function articleVisibleTo(user, article) {
  return article.status === "Published" || user.role === "Admin" || article.author.toString() === user.id;
}

function serializeArticle(article) {
  const value = article.toObject ? article.toObject() : article;
  return {
    _id: value._id,
    title: value.title,
    category: value.category,
    problemDescription: value.problemDescription,
    troubleshooting: value.troubleshooting,
    resolution: value.resolution,
    keywords: value.keywords,
    sourceIncident: value.sourceIncident,
    status: value.status,
    publishedAt: value.publishedAt,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

async function getVisibleArticles(user, query) {
  const visibility = user.role === "Admin"
    ? {}
    : user.role === "IT Support Engineer"
      ? { $or: [{ status: "Published" }, { author: user._id }] }
      : { status: "Published" };
  const filter = { ...visibility };
  if (query.category) {
    if (!CATEGORIES.includes(query.category)) throw httpError(400, "Invalid category filter");
    filter.category = query.category;
  }
  if (typeof query.search === "string" && query.search.trim()) {
    const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 100);
    const search = { $or: [
      { title: { $regex: escaped, $options: "i" } },
      { problemDescription: { $regex: escaped, $options: "i" } },
      { troubleshooting: { $regex: escaped, $options: "i" } },
      { resolution: { $regex: escaped, $options: "i" } },
      { keywords: { $regex: escaped, $options: "i" } },
    ] };
    if (filter.$or) filter.$and = [{ $or: filter.$or }, search];
    else Object.assign(filter, search);
  }
  return filter;
}

async function createArticle(req, res, next) {
  try {
    requireAuthorRole(req.user);
    const data = validateContent(req.body);
    const source = await Incident.findOne({
      _id: data.sourceIncident,
      status: "Resolved",
      ...scopeForUser(req.user),
    }).select("_id category");
    if (!source) throw httpError(404, "Resolved source incident not found or not accessible");
    if (source.category !== data.category) throw httpError(400, "Article category must match its resolved source incident");
    const article = await KnowledgeArticle.create({ ...data, status: "Draft", author: req.user._id });
    await article.populate("sourceIncident", "incidentId");
    return res.status(201).json({ status: "success", data: { article: serializeArticle(article) } });
  } catch (error) {
    return next(error);
  }
}

async function listArticles(req, res, next) {
  try {
    const filter = await getVisibleArticles(req.user, req.query);
    const articles = await KnowledgeArticle.find(filter)
      .populate("sourceIncident", "incidentId")
      .sort({ updatedAt: -1 })
      .limit(100)
      .lean();
    return res.status(200).json({ status: "success", data: { articles: articles.map(serializeArticle) } });
  } catch (error) {
    return next(error);
  }
}

async function updateArticleStatus(req, res, next) {
  try {
    if (!["Admin", "IT Support Engineer"].includes(req.user.role)) throw httpError(403, "Insufficient permissions");
    if (Object.keys(req.body || {}).length !== 1 || !["In Review", "Published"].includes(req.body.status)) {
      throw httpError(400, "Status must be In Review or Published");
    }
    if (!mongoose.isObjectIdOrHexString(req.params.id)) throw httpError(400, "Invalid article ID");
    const article = await KnowledgeArticle.findById(req.params.id);
    if (!article || !articleVisibleTo(req.user, article)) throw httpError(404, "Article not found");
    if (req.body.status === "In Review") {
      if (article.status !== "Draft" || (req.user.role !== "Admin" && article.author.toString() !== req.user.id)) {
        throw httpError(403, "Only the article author or an Admin may submit a draft for review");
      }
      article.status = "In Review";
    } else {
      if (req.user.role !== "Admin") throw httpError(403, "Only an Admin may publish reviewed articles");
      if (article.status !== "In Review") throw httpError(400, "Only an article in review can be published");
      if (containsSensitiveContent(article)) {
        throw httpError(400, "Article content contains personal information or credentials. Revise it before publication.");
      }
      article.status = "Published";
      article.reviewedBy = req.user._id;
      article.publishedAt = new Date();
    }
    await article.save();
    await article.populate("sourceIncident", "incidentId");
    return res.status(200).json({ status: "success", data: { article: serializeArticle(article) } });
  } catch (error) {
    return next(error);
  }
}

async function recommendArticles(req, res, next) {
  try {
    const keys = Object.keys(req.body || {});
    if (!req.body || keys.some((key) => !["title", "description", "category"].includes(key))
      || typeof req.body.title !== "string" || req.body.title.length > 200
      || typeof req.body.description !== "string" || req.body.description.length > 10000
      || (req.body.category !== undefined && !CATEGORIES.includes(req.body.category))) {
      throw httpError(400, "Provide a valid title, description, and optional category");
    }
    const queryText = `${req.body.title} ${req.body.description}`.trim();
    if (!queryText) return res.status(200).json({ status: "success", data: { articles: [] } });
    const articles = await KnowledgeArticle.find({
      status: "Published",
      ...(req.body.category ? { category: req.body.category } : {}),
    })
      .select("title category problemDescription troubleshooting resolution keywords sourceIncident publishedAt")
      .populate("sourceIncident", "incidentId")
      .sort({ publishedAt: -1 })
      .limit(MAX_CANDIDATES)
      .lean();
    const scores = similarityScores(queryText, articles.map((article) => [
      article.title, article.problemDescription, article.troubleshooting, article.resolution, ...article.keywords,
    ].join(" ")));
    const recommendations = articles
      .map((article, index) => ({ article, score: scores[index] }))
      .filter(({ score }) => score >= 0.1)
      .sort((left, right) => right.score - left.score)
      .slice(0, MAX_RECOMMENDATIONS)
      .map(({ article, score }) => ({ ...serializeArticle(article), similarity: Math.round(score * 1000) / 10 }));
    return res.status(200).json({ status: "success", data: { articles: recommendations, method: "TF-IDF and cosine similarity" } });
  } catch (error) {
    return next(error);
  }
}

module.exports = { createArticle, listArticles, recommendArticles, updateArticleStatus, validateContent, serializeArticle };
