const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const { MongoMemoryServer } = require("mongodb-memory-server");
const User = require("../models/User");
const app = require("../app");
const healthRoutes = require("../routes/healthRoutes");
const createAuthRouter = require("../routes/authRoutes");
const { authenticate, authorizeRoles } = require("../middleware/auth");
const notFound = require("../middleware/notFound");
const errorHandler = require("../middleware/errorHandler");

process.env.JWT_SECRET = "resolveops-isolated-test-secret-for-tests";
process.env.JWT_EXPIRES_IN = "1h";

let mongo;

before(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await User.init();
});

after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

async function createApi() {
  await User.deleteMany({});

  const app = express();
  app.use(express.json());
  app.use("/api/health", healthRoutes);
  app.use("/api/auth", createAuthRouter());
  app.get("/api/test/admin", authenticate, authorizeRoles("Admin"), (req, res) => {
    res.json({ status: "ok" });
  });
  app.use(notFound);
  app.use(errorHandler);

  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();

  return {
    request: (path, options) => fetch(`http://127.0.0.1:${address.port}${path}`, options),
    close: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    }),
  };
}

async function withApi(callback) {
  const api = await createApi();
  try {
    await callback(api);
  } finally {
    await api.close();
  }
}

const credentials = {
  name: "Test Reporter",
  email: "reporter@example.com",
  password: "StrongPassword123!",
};

test("registers a Reporter and never returns the password hash or permits role escalation", async () => {
  await withApi(async ({ request }) => {
    const response = await request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...credentials, role: "Admin" }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.data.user.role, "Reporter");
    assert.equal(body.data.user.email, credentials.email);
    assert.equal("password" in body.data.user, false);
    assert.equal("passwordHash" in body.data.user, false);
    assert.equal(typeof body.data.token, "string");
  });
});

test("rejects duplicate emails and missing or invalid registration fields", async () => {
  await withApi(async ({ request }) => {
    const send = (payload) => request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });

    assert.equal((await send(credentials)).status, 201);
    assert.equal((await send({ ...credentials, email: "REPORTER@example.com" })).status, 409);
    assert.equal((await send({ name: "Missing fields" })).status, 400);
    assert.equal((await send({ ...credentials, email: "not-an-email" })).status, 400);
    assert.equal((await send({ ...credentials, password: "short" })).status, 400);
  });
});

test("logs in, rejects incorrect passwords, and returns authenticated user at /me", async () => {
  await withApi(async ({ request }) => {
    await request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(credentials),
    });

    const login = async (password) => request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: credentials.email, password }),
    });
    const successfulLogin = await login(credentials.password);
    const loginBody = await successfulLogin.json();

    assert.equal(successfulLogin.status, 200);
    assert.equal(loginBody.data.user.role, "Reporter");
    assert.equal("passwordHash" in loginBody.data.user, false);
    assert.equal((await login("WrongPassword123!")).status, 401);
    assert.equal((await login("a".repeat(73))).status, 400);

    const me = await request("/api/auth/me", {
      headers: { authorization: `Bearer ${loginBody.data.token}` },
    });
    const meBody = await me.json();
    assert.equal(me.status, 200);
    assert.equal(meBody.data.user.email, credentials.email);
    assert.equal("passwordHash" in meBody.data.user, false);
  });
});

test("rejects missing and invalid bearer tokens and enforces role authorization", async () => {
  await withApi(async ({ request }) => {
    assert.equal((await request("/api/auth/me")).status, 401);
    assert.equal((await request("/api/auth/me", {
      headers: { authorization: "Bearer invalid.token.value" },
    })).status, 401);

    const registration = await request("/api/auth/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(credentials),
    });
    const { data } = await registration.json();
    const expiredToken = jwt.sign(
      { sub: data.user._id },
      process.env.JWT_SECRET,
      { expiresIn: -1 },
    );
    assert.equal((await request("/api/auth/me", {
      headers: { authorization: `Bearer ${expiredToken}` },
    })).status, 401);

    const forbidden = await request("/api/test/admin", {
      headers: { authorization: `Bearer ${data.token}` },
    });
    assert.equal(forbidden.status, 403);

    await User.findByIdAndDelete(data.user._id);
    assert.equal((await request("/api/auth/me", {
      headers: { authorization: `Bearer ${data.token}` },
    })).status, 401);
  });
});

test("rate limits repeated authentication requests and preserves health and 404 endpoints", async () => {
  await withApi(async ({ request }) => {
    assert.deepEqual(await (await request("/api/health")).json(), { status: "ok" });
    assert.equal((await request("/does-not-exist")).status, 404);

    const send = () => request("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: credentials.email, password: credentials.password }),
    });
    let response;
    for (let attempt = 0; attempt < 11; attempt += 1) {
      response = await send();
    }
    assert.equal(response.status, 429);
  });
});

test("mounts auth routes in the application without changing health or 404 responses", async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const request = (path) => fetch(`http://127.0.0.1:${address.port}${path}`);

  try {
    assert.deepEqual(await (await request("/api/health")).json(), { status: "ok" });
    assert.equal((await request("/api/auth/me")).status, 401);
    assert.equal((await request("/does-not-exist")).status, 404);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
