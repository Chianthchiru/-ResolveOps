const Incident = require("../models/Incident");
const { scopeForUser } = require("./incidentController");
const { classifyIncident, similarityScores } = require("../services/incidentIntelligence");

const MAX_CANDIDATES = 200;
const MAX_RESULTS = 5;
const MIN_SIMILARITY = 0.12;

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validateText(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)
    || Object.keys(body).some((key) => !["title", "description"].includes(key))) {
    throw badRequest("Request must contain only title and description");
  }
  if (typeof body.title !== "string" || body.title.length > 200
    || typeof body.description !== "string" || body.description.length > 10000) {
    throw badRequest("Title and description must be strings within the incident field limits");
  }
  return `${body.title} ${body.description}`.trim();
}

async function analyzeIncident(req, res, next) {
  try {
    validateText(req.body);
    return res.status(200).json({ status: "success", data: classifyIncident(req.body) });
  } catch (error) {
    return next(error);
  }
}

async function findDuplicates(req, res, next) {
  try {
    const queryText = validateText(req.body);
    if (!queryText) return res.status(200).json({ status: "success", data: { duplicates: [], candidateLimit: MAX_CANDIDATES } });

    const candidates = await Incident.find(scopeForUser(req.user))
      .select("incidentId title description category priority status assignedEngineer slaDeadline updatedAt")
      .populate("assignedEngineer", "name")
      .sort({ updatedAt: -1 })
      .limit(MAX_CANDIDATES)
      .lean();
    const scores = similarityScores(queryText, candidates.map(({ title, description }) => `${title} ${description}`));
    const duplicates = candidates
      .map((incident, index) => ({ incident, score: scores[index] }))
      .filter(({ score }) => score >= MIN_SIMILARITY)
      .sort((left, right) => right.score - left.score)
      .slice(0, MAX_RESULTS)
      .map(({ incident, score }) => ({
        _id: incident._id,
        incidentId: incident.incidentId,
        title: incident.title,
        category: incident.category,
        priority: incident.priority,
        status: incident.status,
        assignedEngineer: incident.assignedEngineer,
        slaDeadline: incident.slaDeadline,
        similarity: Math.round(score * 1000) / 10,
      }));

    return res.status(200).json({
      status: "success",
      data: { duplicates, candidateLimit: MAX_CANDIDATES, method: "TF-IDF and cosine similarity" },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { analyzeIncident, findDuplicates };
