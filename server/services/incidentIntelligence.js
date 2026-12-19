const { calculatePriority } = require("./incidentRules");

const CATEGORY_RULES = [
  ["Network", /\b(network|wifi|wi-fi|vpn|connectivity|dns|router|switch|firewall)\b/gi],
  ["Hardware", /\b(hardware|laptop|desktop|monitor|printer|keyboard|disk|drive|device)\b/gi],
  ["Security", /\b(security|malware|phishing|breach|ransomware|suspicious|compromised)\b/gi],
  ["Database", /\b(database|sql|query|mongodb|postgres|oracle|deadlock)\b/gi],
  ["Access Management", /\b(access|permission|login|password|account|authentication|authorization|locked out)\b/gi],
  ["Software", /\b(application|software|app|crash|error|bug|install|update|deployment)\b/gi],
];

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "been", "but", "by", "can", "cannot",
  "do", "does", "for", "from", "has", "have", "i", "in", "into", "is", "it", "its",
  "my", "of", "on", "or", "our", "please", "the", "their", "they", "this", "to",
  "was", "we", "were", "with", "you", "your",
]);

function normalizeText(value) {
  return String(value || "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function classifyIncident({ title = "", description = "" }) {
  const text = `${title} ${description}`.trim();
  if (text.length < 12 || text.split(/\s+/).length < 3) {
    return {
      reliable: false,
      clarification: "Add a few details about the affected service, symptoms, and who is impacted.",
      recommendations: {},
      reasons: [],
    };
  }

  const reasons = [];
  let category;
  for (const [candidate, pattern] of CATEGORY_RULES) {
    pattern.lastIndex = 0;
    const matches = text.match(pattern) || [];
    if (matches.length && (!category || matches.length > category.matches.length)) {
      category = { name: candidate, matches };
    }
  }
  if (category) reasons.push(`Category matched ${[...new Set(category.matches.map((word) => word.toLowerCase()))].join(", ")}.`);

  const impactSignals = [
    { level: "High", pattern: /\b(all users|everyone|entire company|company[- ]wide|multiple departments|production|critical service)\b/i },
    { level: "Medium", pattern: /\b(team|department|several users|multiple users|shared service)\b/i },
    { level: "Low", pattern: /\b(one user|single user|only me|my workstation|individual)\b/i },
  ];
  const urgencySignals = [
    { level: "High", pattern: /\b(down|outage|blocked|cannot work|unable to work|urgent|immediately|business stopped)\b/i },
    { level: "Medium", pattern: /\b(degraded|intermittent|slow|workaround|delayed)\b/i },
    { level: "Low", pattern: /\b(non[- ]urgent|when available|minor|cosmetic)\b/i },
  ];
  const impactMatch = impactSignals.find(({ pattern }) => pattern.test(text));
  const urgencyMatch = urgencySignals.find(({ pattern }) => pattern.test(text));
  if (impactMatch) reasons.push(`Impact evidence: “${text.match(impactMatch.pattern)[0]}”.`);
  if (urgencyMatch) reasons.push(`Urgency evidence: “${text.match(urgencyMatch.pattern)[0]}”.`);

  const recommendations = {};
  if (category) recommendations.category = category.name;
  if (impactMatch) recommendations.impact = impactMatch.level;
  if (urgencyMatch) recommendations.urgency = urgencyMatch.level;
  if (impactMatch && urgencyMatch) {
    recommendations.priority = calculatePriority(impactMatch.level, urgencyMatch.level);
    reasons.push("Priority uses the existing impact/urgency matrix.");
  }

  const specialization = category?.name === "Network" ? "Network" :
    category?.name === "Security" ? "Security" :
      category?.name === "Database" ? "Database" :
        category?.name === "Hardware" ? "Hardware" :
          category?.name === "Access Management" ? "Identity and Access" :
            category?.name === "Software" ? "Applications" : undefined;
  if (specialization) recommendations.specialization = specialization;

  const troubleshooting = category ? {
    Network: ["Confirm whether the issue affects one device or multiple users.", "Check network connectivity and capture any DNS or VPN error."],
    Hardware: ["Check power, cabling, and device status indicators.", "Record the device model and any error codes."],
    Security: ["Avoid interacting with suspicious files or links.", "Preserve the alert details and notify the security team through approved channels."],
    Database: ["Capture the affected database/service and exact error or query.", "Check whether the issue is isolated or affects dependent services."],
    "Access Management": ["Confirm the affected account and application.", "Record the exact sign-in or permission error; do not share passwords."],
    Software: ["Capture the application version and exact error message.", "Check whether restarting or a documented workaround changes the behavior."],
  }[category.name] : [];

  return {
    reliable: Object.keys(recommendations).length > 0,
    clarification: Object.keys(recommendations).length ? null : "No reliable recommendation yet. Describe the affected service, symptoms, impact, and urgency.",
    recommendations,
    reasons,
    troubleshooting,
    intelligence: "Explainable rule-based guidance; not generative AI or a trained machine-learning model.",
  };
}

function tokenize(value) {
  return normalizeText(value).split(" ").filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

function similarityScores(query, documents) {
  const queryTokens = tokenize(query);
  if (!queryTokens.length || !documents.length) return documents.map(() => 0);

  const documentTokens = documents.map(tokenize);
  const allDocuments = [queryTokens, ...documentTokens];
  const documentFrequency = new Map();
  for (const tokens of allDocuments) {
    for (const term of new Set(tokens)) documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
  }
  const idf = (term) => Math.log(1 + allDocuments.length / (1 + (documentFrequency.get(term) || 0)));
  const vectorize = (tokens) => {
    const frequencies = new Map();
    for (const token of tokens) frequencies.set(token, (frequencies.get(token) || 0) + 1);
    const vector = new Map();
    for (const [term, count] of frequencies) vector.set(term, (1 + Math.log(count)) * idf(term));
    return vector;
  };
  const queryVector = vectorize(queryTokens);
  const norm = (vector) => Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
  const queryNorm = norm(queryVector);
  return documentTokens.map((tokens) => {
    const vector = vectorize(tokens);
    const denominator = queryNorm * norm(vector);
    if (!denominator) return 0;
    let dot = 0;
    for (const [term, value] of queryVector) dot += value * (vector.get(term) || 0);
    return dot / denominator;
  });
}

module.exports = { classifyIncident, normalizeText, similarityScores };
