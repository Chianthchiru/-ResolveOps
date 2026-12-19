const express = require("express");
const { rateLimit } = require("express-rate-limit");
const { body, validationResult } = require("express-validator");
const { currentUser, login, register } = require("../controllers/authController");
const { authenticate } = require("../middleware/auth");

const registrationValidation = [
  body("name").isString().trim().isLength({ min: 2, max: 100 }),
  body("email").isEmail().normalizeEmail(),
  body("password")
    .isString()
    .isLength({ min: 8, max: 72 })
    .custom((password) => Buffer.byteLength(password, "utf8") <= 72),
];

const loginValidation = [
  body("email").isEmail().normalizeEmail(),
  body("password")
    .isString()
    .isLength({ min: 1, max: 72 })
    .custom((password) => Buffer.byteLength(password, "utf8") <= 72),
];

function validate(req, res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      status: "error",
      message: "Invalid request data",
      errors: errors.array().map(({ path, msg }) => ({ field: path, message: msg })),
    });
  }
  return next();
}

function createAuthRouter() {
  const router = express.Router();
  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: { status: "error", message: "Too many authentication attempts; try again later" },
  });

  const sessionLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false, message: { status: "error", message: "Too many session requests; try again later" } });
  router.post("/register", authLimiter, registrationValidation, validate, register);
  router.post("/login", authLimiter, loginValidation, validate, login);
  router.get("/me", sessionLimiter, authenticate, currentUser);

  return router;
}

module.exports = createAuthRouter;
