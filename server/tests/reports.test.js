const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const User = require("../models/User");
const createReportRouter = require("../routes/reportRoutes");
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
    admin: await createUser("Admin", "admin@example.com"),
    reporter: await createUser("Reporter", "reporter@example.com"),
  };
});

async function createUser(role, email) {
  return User.create({ name: role, email, passwordHash: "StrongPassword123!", role });
}

function createApi() {
  const serverApp = express();
  serverApp.use("/api/reports", createReportRouter());
  serverApp.use(notFound);
  serverApp.use(errorHandler);
  const server = serverApp.listen(0);
  return new Promise((resolve) => {
    server.once("listening", () => {
      const { port } = server.address();
      resolve({
        request: (path, user) => fetch(`http://127.0.0.1:${port}${path}`, {
          headers: user ? { authorization: `Bearer ${jwt.sign({ sub: user.id }, process.env.JWT_SECRET)}` } : {},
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

async function createIncident(overrides = {}) {
  const incident = new Incident({
    title: "Routine service issue",
    description: "A service issue affects a small group of users.",
    category: "Software",
    impact: "Low",
    urgency: "Low",
    reporter: users.reporter._id,
    ...overrides,
  });
  await incident.save();
  return incident;
}

test("reports are Admin-only, validate filters, and calculate actual filtered metrics", async () => {
  const today = new Date().toISOString().slice(0, 10);
  await createIncident({ title: "Normal incident" });
  await createIncident({ title: "Critical database", category: "Database", impact: "High", urgency: "High" });
  await withApi(async ({ request }) => {
    assert.equal((await request("/api/reports/summary")).status, 401);
    assert.equal((await request("/api/reports/summary", users.reporter)).status, 403);
    const response = await request(`/api/reports/summary?from=${today}&to=${today}&category=Database`, users.admin);
    const report = (await response.json()).data;
    assert.equal(response.status, 200);
    assert.equal(report.total, 1);
    assert.equal(report.critical, 1);
    assert.equal(report.slaComplianceDenominator, 1);
    assert.equal((await request("/api/reports/summary?status=unknown", users.admin)).status, 400);
    assert.equal((await request("/api/reports/summary?reporter=abc", users.admin)).status, 400);
    assert.equal((await request("/api/reports/summary?from=2026-03-01&to=2025-01-01", users.admin)).status, 400);
  });
});

test("CSV export is role-authorized and protects spreadsheet formula fields", async () => {
  await createIncident({ title: '=HYPERLINK("https://example.com","click")' });
  await withApi(async ({ request }) => {
    assert.equal((await request("/api/reports/incidents.csv", users.reporter)).status, 403);
    const response = await request("/api/reports/incidents.csv?category=Software", users.admin);
    const csv = await response.text();
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/csv/);
    assert.match(csv, /"'\=HYPERLINK/);
    assert.equal(response.headers.get("x-export-truncated"), "false");
    assert.ok(csv.includes('"reporter"'));
    assert.ok(!csv.includes("reporter@example.com"));
    const summaryResponse = await request("/api/reports/summary.csv?category=Software", users.admin);
    const summaryCsv = await summaryResponse.text();
    assert.equal(summaryResponse.status, 200);
    assert.match(summaryCsv, /"total_incidents","1"/);
    assert.match(summaryCsv, /"priority_P4"/);
    assert.match(summaryResponse.headers.get("content-type"), /text\/csv/);
  });
});
