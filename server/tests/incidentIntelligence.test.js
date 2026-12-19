const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const User = require("../models/User");
const { classifyIncident, normalizeText, similarityScores } = require("../services/incidentIntelligence");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");

process.env.JWT_SECRET = "resolveops-isolated-test-secret-for-tests";

let mongo;
let users;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Incident.deleteMany({});
  await mongoose.connection.collection("incidentcounters").deleteMany({});
  await User.deleteMany({});
  users = {
    reporter: await createUser("Reporter", "reporter@example.com"),
    anotherReporter: await createUser("Reporter", "another@example.com"),
    admin: await createUser("Admin", "admin@example.com"),
    engineer: await createUser("IT Support Engineer", "engineer@example.com"),
  };
});

async function createUser(role, email) {
  return User.create({ name: role, email, passwordHash: "StrongPassword123!", role });
}

function createApi() {
  const serverApp = express();
  serverApp.use(express.json());
  serverApp.use("/api/intelligence", require("../routes/intelligenceRoutes")());
  serverApp.use(notFound);
  serverApp.use(errorHandler);
  const server = serverApp.listen(0);
  return new Promise((resolve) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        request: (path, user, payload) => fetch(`http://127.0.0.1:${port}${path}`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(user ? { authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` } : {}),
          },
          ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
        }),
        close: () => new Promise((done, reject) => {
          server.close((error) => error ? reject(error) : done());
        }),
      });
    });
  });
}

async function withApi(callback) {
  const api = await createApi();
  try {
    await callback(api);
  } finally {
    await api.close();
  }
}

async function createIncident(reporter, title, description, status = "Open") {
  const incident = new Incident({
    title,
    description,
    category: "Network",
    impact: "High",
    urgency: "High",
    reporter: reporter._id,
    status,
  });
  await incident.save();
  return incident;
}

test("classifies supported evidence with matrix priority and explains uncertain input", () => {
  const result = classifyIncident({
    title: "Production VPN outage",
    description: "All users cannot reach the network. The production service is down.",
  });
  assert.equal(result.reliable, true);
  assert.equal(result.recommendations.category, "Network");
  assert.equal(result.recommendations.impact, "High");
  assert.equal(result.recommendations.urgency, "High");
  assert.equal(result.recommendations.priority, "P1");
  assert.ok(result.reasons.some((reason) => reason.includes("existing impact/urgency matrix")));
  assert.ok(result.troubleshooting.length > 0);
  assert.match(result.intelligence, /rule-based/);

  const unclear = classifyIncident({ title: "Help", description: "Something is wrong" });
  assert.equal(unclear.reliable, false);
  assert.match(unclear.clarification, /No reliable recommendation/);
  assert.deepEqual(unclear.recommendations, {});
});

test("normalizes text and computes TF-IDF cosine scores for related and unrelated descriptions", () => {
  assert.equal(normalizeText("  VPN—Connection  "), "vpn connection");
  const scores = similarityScores(
    "production VPN users cannot connect",
    ["Production VPN users cannot connect to network", "Printer paper is jammed"],
  );
  assert.ok(scores[0] > scores[1]);
  assert.ok(scores[0] > 0.3);
  assert.equal(similarityScores(" ", ["some text"])[0], 0);
  assert.deepEqual(similarityScores("some text", []), []);
});

test("analysis and duplicate endpoints require authentication and validate input", async () => {
  await withApi(async ({ request }) => {
    assert.equal((await request("/api/intelligence/analyze", null, { title: "Network outage", description: "All users cannot connect" })).status, 401);
    assert.equal((await request("/api/intelligence/analyze", users.reporter, { title: "Network outage", description: "All users cannot connect", priority: "P1" })).status, 400);
    const response = await request("/api/intelligence/analyze", users.reporter, {
      title: "Network outage",
      description: "All users cannot connect",
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.recommendations.priority, "P1");
  });
});

test("duplicate endpoint searches only visible incidents and handles empty/unrelated candidates", async () => {
  const owned = await createIncident(users.reporter, "VPN down for production", "All staff cannot connect to corporate VPN.");
  await createIncident(users.anotherReporter, "VPN down for production", "All staff cannot connect to corporate VPN.");

  await withApi(async ({ request }) => {
    const payload = { title: "Corporate VPN unavailable", description: "Staff cannot connect to the production VPN." };
    const reporterResponse = await request("/api/intelligence/duplicates", users.reporter, payload);
    const reporterData = (await reporterResponse.json()).data.duplicates;
    assert.equal(reporterResponse.status, 200);
    assert.equal(reporterData.length, 1);
    assert.equal(reporterData[0].incidentId, owned.incidentId);
    assert.ok(reporterData[0].similarity > 0);

    const engineerResponse = await request("/api/intelligence/duplicates", users.engineer, payload);
    assert.deepEqual((await engineerResponse.json()).data.duplicates, []);

    await Incident.deleteMany({});
    const empty = await request("/api/intelligence/duplicates", users.reporter, payload);
    assert.deepEqual((await empty.json()).data.duplicates, []);
    assert.equal(empty.status, 200);
  });
});
