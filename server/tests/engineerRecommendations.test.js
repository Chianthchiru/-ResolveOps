const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const User = require("../models/User");
const createAdminRouter = require("../routes/adminRoutes");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");
const { recommendEngineers } = require("../services/engineerRecommendations");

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
    admin: await User.create({ name: "Admin", email: "admin@example.com", passwordHash: "StrongPassword123!", role: "Admin" }),
    reporter: await User.create({ name: "Reporter", email: "reporter@example.com", passwordHash: "StrongPassword123!", role: "Reporter" }),
    engineer: await User.create({ name: "Engineer", email: "engineer@example.com", passwordHash: "StrongPassword123!", role: "IT Support Engineer" }),
  };
});

function createApi() {
  const serverApp = express();
  serverApp.use(express.json());
  serverApp.use("/api/admin", createAdminRouter());
  serverApp.use(notFound);
  serverApp.use(errorHandler);
  const server = serverApp.listen(0);
  return new Promise((resolve) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        request: (path, user, options = {}) => fetch(`http://127.0.0.1:${port}${path}`, {
          ...options,
          headers: {
            ...(options.body ? { "content-type": "application/json" } : {}),
            ...(user ? { authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` } : {}),
          },
        }),
        close: () => new Promise((done, reject) => server.close((error) => error ? reject(error) : done())),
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

test("engineer scoring explains specialization, workload, critical incidents, and sufficient history", () => {
  const engineers = [
    { _id: "a", name: "A", specializations: ["Network"] },
    { _id: "b", name: "B", specializations: [] },
  ];
  const recommendations = recommendEngineers({
    engineers,
    category: "Network",
    workloads: new Map([["a", { active: 2, critical: 1 }], ["b", { active: 0, critical: 0 }]]),
    resolutionHistory: new Map([["a", 3], ["b", 1]]),
  });
  assert.equal(recommendations[0].engineer._id, "a");
  assert.equal(recommendations[0].score, 85);
  assert.equal(recommendations[0].activeWorkload, 2);
  assert.equal(recommendations[0].criticalWorkload, 1);
  assert.ok(recommendations[0].reasons.some((reason) => reason.includes("Specialization matches")));
  assert.ok(recommendations[0].reasons.some((reason) => reason.includes("resolved incidents")));
  assert.equal(recommendations[1].score, 40);
  const legacyEngineer = recommendEngineers({
    engineers: [{ _id: "legacy", name: "Legacy" }],
    category: "Network",
    workloads: new Map(),
    resolutionHistory: new Map(),
  });
  assert.deepEqual(legacyEngineer[0].engineer.specializations, []);
});

test("specialization management and assignment recommendations are Admin-only", async () => {
  await withApi(async ({ request }) => {
    const list = await request("/api/admin/engineers", users.reporter);
    assert.equal(list.status, 403);
    assert.equal((await request("/api/admin/engineers", null)).status, 401);

    const update = await request(`/api/admin/engineers/${users.engineer.id}/specializations`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ specializations: ["Network", "Security"] }),
    });
    assert.equal(update.status, 200);
    assert.deepEqual((await update.json()).data.engineer.specializations, ["Network", "Security"]);
    const listedEngineers = await request("/api/admin/engineers", users.admin);
    const listedEngineer = (await listedEngineers.json()).data.engineers[0];
    assert.equal(listedEngineer.activeWorkload, 0);
    assert.equal(listedEngineer.criticalWorkload, 0);

    const invalid = await request(`/api/admin/engineers/${users.engineer.id}/specializations`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ specializations: ["Network", "Network"] }),
    });
    assert.equal(invalid.status, 400);

    const incident = new Incident({
      title: "Network unavailable",
      description: "Office network is unavailable.",
      category: "Network",
      impact: "High",
      urgency: "High",
      reporter: users.reporter._id,
    });
    await incident.save();
    const recommendations = await request(`/api/admin/incidents/${incident.id}/assignment-recommendations`, users.admin);
    const recommendationData = (await recommendations.json()).data;
    assert.equal(recommendations.status, 200);
    assert.equal(recommendationData.recommendations[0].engineer._id, users.engineer.id);
    assert.equal(recommendationData.recommendations[0].score, 95);
    assert.equal((await request(`/api/admin/incidents/${incident.id}/assignment-recommendations`, users.reporter)).status, 403);
  });
});

test("assignment recommendations report when no eligible engineer exists", async () => {
  await User.deleteMany({ role: "IT Support Engineer" });
  const incident = new Incident({
    title: "Network unavailable",
    description: "Office network is unavailable.",
    category: "Network",
    impact: "High",
    urgency: "High",
    reporter: users.reporter._id,
  });
  await incident.save();
  await withApi(async ({ request }) => {
    const response = await request(`/api/admin/incidents/${incident.id}/assignment-recommendations`, users.admin);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data.recommendations, []);
  });
});
