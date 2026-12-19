const assert = require("node:assert/strict");
const { after, before, beforeEach, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const { MongoMemoryServer } = require("mongodb-memory-server");
const Incident = require("../models/Incident");
const KnowledgeArticle = require("../models/KnowledgeArticle");
const User = require("../models/User");
const createKnowledgeRouter = require("../routes/knowledgeRoutes");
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
  await KnowledgeArticle.deleteMany({});
  await mongoose.connection.collection("incidentcounters").deleteMany({});
  await User.deleteMany({});
  users = {
    reporter: await createUser("Reporter", "reporter@example.com"),
    anotherReporter: await createUser("Reporter", "another@example.com"),
    admin: await createUser("Admin", "admin@example.com"),
    engineer: await createUser("IT Support Engineer", "engineer@example.com"),
    anotherEngineer: await createUser("IT Support Engineer", "another-engineer@example.com"),
  };
});

async function createUser(role, email) {
  return User.create({ name: role, email, passwordHash: "StrongPassword123!", role });
}

function createApi() {
  const serverApp = express();
  serverApp.use(express.json());
  serverApp.use("/api/knowledge", createKnowledgeRouter());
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

async function createIncident(reporter, status = "Resolved", assignedEngineer = null) {
  const incident = new Incident({
    title: "VPN connection failure",
    description: "Corporate VPN failed for the remote team.",
    category: "Network",
    impact: "Medium",
    urgency: "High",
    reporter: reporter._id,
    assignedEngineer,
    status,
    resolutionNotes: status === "Resolved" ? "Recreated VPN configuration and verified connectivity." : "",
  });
  await incident.save();
  return incident;
}

const articleInput = (sourceIncident, overrides = {}) => ({
  title: "Repair a VPN connection profile",
  category: "Network",
  problemDescription: "Remote users cannot connect to the corporate VPN service.",
  troubleshooting: "Verify the gateway address and confirm that the VPN client is using the current approved profile.",
  resolution: "Install the approved profile again and confirm that the connection succeeds.",
  keywords: ["VPN", "remote access", "profile"],
  sourceIncident: sourceIncident.id,
  ...overrides,
});

test("knowledge articles require authorized authors, a resolved visible source, and screened content", async () => {
  const source = await createIncident(users.engineer, "Resolved", users.engineer._id);
  const hidden = await createIncident(users.anotherReporter);
  await withApi(async ({ request }) => {
    const invalidBody = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(null),
    });
    assert.equal(invalidBody.status, 400);
    const reporterCreate = await request("/api/knowledge/articles", users.reporter, {
      method: "POST",
      body: JSON.stringify(articleInput(source)),
    });
    assert.equal(reporterCreate.status, 403);

    const inaccessible = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(articleInput(hidden)),
    });
    assert.equal(inaccessible.status, 404);

    const secret = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(articleInput(source, { resolution: "Contact admin@example.com to reset the connection." })),
    });
    assert.equal(secret.status, 400);
    const cloudCredential = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(articleInput(source, {
        troubleshooting: "Verify the AWS key AKIAIOSFODNN7EXAMPLE in the deployment configuration.",
      })),
    });
    assert.equal(cloudCredential.status, 400);

    const create = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(articleInput(source)),
    });
    const created = (await create.json()).data.article;
    assert.equal(create.status, 201);
    assert.equal(created.status, "Draft");
    assert.equal(created.sourceIncident.incidentId, source.incidentId);
    assert.equal("author" in created, false);

    const visibleToOther = await request("/api/knowledge/articles", users.anotherEngineer);
    assert.equal((await visibleToOther.json()).data.articles.length, 0);
    const visibleToAdmin = await request("/api/knowledge/articles", users.admin);
    assert.equal((await visibleToAdmin.json()).data.articles.length, 1);
  });
});

test("articles require review before Admin publication and only published matches are recommended", async () => {
  const source = await createIncident(users.engineer, "Resolved", users.engineer._id);
  await withApi(async ({ request }) => {
    const create = await request("/api/knowledge/articles", users.engineer, {
      method: "POST",
      body: JSON.stringify(articleInput(source)),
    });
    const { data } = await create.json();

    const publishBeforeReview = await request(`/api/knowledge/articles/${data.article._id}/status`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ status: "Published" }),
    });
    assert.equal(publishBeforeReview.status, 400);

    const submit = await request(`/api/knowledge/articles/${data.article._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "In Review" }),
    });
    assert.equal(submit.status, 200);
    const unauthorizedPublish = await request(`/api/knowledge/articles/${data.article._id}/status`, users.engineer, {
      method: "PATCH",
      body: JSON.stringify({ status: "Published" }),
    });
    assert.equal(unauthorizedPublish.status, 403);

    const unpublishedSuggestions = await request("/api/knowledge/recommendations", users.reporter, {
      method: "POST",
      body: JSON.stringify({ title: "VPN connection profile failure", description: "Remote team VPN cannot connect." }),
    });
    assert.deepEqual((await unpublishedSuggestions.json()).data.articles, []);

    const publish = await request(`/api/knowledge/articles/${data.article._id}/status`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ status: "Published" }),
    });
    assert.equal(publish.status, 200);
    assert.equal((await publish.json()).data.article.status, "Published");

    const unsafeDraft = await KnowledgeArticle.create({
      ...articleInput(source, { resolution: "Configure AWS key AKIAIOSFODNN7EXAMPLE for the deployment." }),
      sourceIncident: source._id,
      author: users.engineer._id,
      status: "In Review",
    });
    const unsafePublish = await request(`/api/knowledge/articles/${unsafeDraft.id}/status`, users.admin, {
      method: "PATCH",
      body: JSON.stringify({ status: "Published" }),
    });
    assert.equal(unsafePublish.status, 400);
    assert.equal((await KnowledgeArticle.findById(unsafeDraft.id)).status, "In Review");

    const suggestions = await request("/api/knowledge/recommendations", users.reporter, {
      method: "POST",
      body: JSON.stringify({ title: "VPN connection profile failure", description: "Remote team VPN cannot connect." }),
    });
    const suggestionData = (await suggestions.json()).data;
    assert.equal(suggestions.status, 200);
    assert.equal(suggestionData.articles[0].title, "Repair a VPN connection profile");

    const search = await request("/api/knowledge/articles?search=approved%20profile", users.reporter);
    assert.equal((await search.json()).data.articles.length, 1);
    assert.equal((await request("/api/knowledge/articles", null)).status, 401);
  });
});
