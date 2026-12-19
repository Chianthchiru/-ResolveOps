const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const Notification = require("../models/Notification");
const User = require("../models/User");
const createIncidentRouter = require("../routes/incidentRoutes");
const createNotificationRouter = require("../routes/notificationRoutes");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");

process.env.JWT_SECRET = "resolveops-isolated-test-secret-for-tests";

let mongo;
let users;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Notification.init();
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

beforeEach(async () => {
  await Incident.deleteMany({});
  await Notification.deleteMany({});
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
  serverApp.use("/api/incidents", createIncidentRouter());
  serverApp.use("/api/notifications", createNotificationRouter());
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

async function createIncident(request, user) {
  const response = await request("/api/incidents", user, {
    method: "POST",
    body: JSON.stringify({
      title: "Network access issue",
      description: "Users cannot reach the corporate network.",
      category: "Network",
      impact: "Medium",
      urgency: "High",
    }),
  });
  assert.equal(response.status, 201);
  return (await response.json()).data.incident;
}

test("assignment, comments and status changes create participant notifications with private access", async () => {
  await withApi(async ({ request }) => {
    const incident = await createIncident(request, users.reporter);
    await request(`/api/incidents/${incident._id}/assign`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ assignedEngineer: users.engineer.id }),
    });
    const assignmentNotification = await request("/api/notifications", users.reporter);
    assert.equal((await assignmentNotification.json()).data.notifications.length, 1);
    assert.equal((await request("/api/notifications", users.anotherReporter)).status, 200);
    assert.equal((await request("/api/notifications")).status, 401);

    await request(`/api/incidents/${incident._id}/comments`, users.reporter, {
      method: "POST",
      body: JSON.stringify({ body: "I can reproduce the issue." }),
    });
    const engineerNotifications = (await (await request("/api/notifications", users.engineer)).json()).data.notifications;
    assert.equal(engineerNotifications.length, 2);
    assert.ok(engineerNotifications.some((notification) => notification.type === "assignment"));
    assert.equal(engineerNotifications[0].type, "comment");

    await request(`/api/incidents/${incident._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "In Progress" }),
    });
    const reporterNotifications = (await (await request("/api/notifications", users.reporter)).json()).data.notifications;
    assert.equal(reporterNotifications.length, 2);
    assert.ok(reporterNotifications.some((notification) => notification.type === "status"));

    const otherRead = await request(`/api/notifications/${reporterNotifications[0]._id}/read`, users.anotherReporter, { method: "PATCH" });
    assert.equal(otherRead.status, 404);
    const markRead = await request(`/api/notifications/${reporterNotifications[0]._id}/read`, users.reporter, { method: "PATCH" });
    assert.equal(markRead.status, 200);
    const markAll = await request("/api/notifications/read-all", users.reporter, { method: "POST" });
    assert.equal(markAll.status, 200);
    assert.equal((await markAll.json()).data.updatedCount, 1);
    assert.equal((await (await request("/api/notifications", users.reporter)).json()).data.unreadCount, 0);
  });
});

test("SLA polling creates deduplicated notices and documents opportunistic checks", async () => {
  await withApi(async ({ request }) => {
    const incident = await createIncident(request, users.reporter);
    await Incident.updateOne({ _id: incident._id }, { $set: { slaDeadline: new Date(Date.now() + 10 * 60 * 1000) } });
    const first = await request("/api/notifications", users.reporter);
    const firstData = (await first.json()).data;
    assert.equal(first.status, 200);
    assert.equal(firstData.notifications.length, 1);
    assert.equal(firstData.notifications[0].type, "sla_approaching");
    assert.match(firstData.slaCheck, /no continuous background worker/);

    await request("/api/notifications", users.reporter);
    assert.equal(await Notification.countDocuments({ recipient: users.reporter._id }), 1);
  });
});
