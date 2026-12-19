const jwt = require("jsonwebtoken");
const User = require("../models/User");

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters");
  }
  return secret;
}

function authenticate(req, res, next) {
  const authorization = req.get("authorization");
  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({ status: "error", message: "Authentication required" });
  }

  let payload;
  try {
    payload = jwt.verify(authorization.slice(7), getJwtSecret());
  } catch {
    return res.status(401).json({ status: "error", message: "Invalid or expired token" });
  }

  User.findById(payload.sub)
    .then((user) => {
      if (!user) {
        return res.status(401).json({ status: "error", message: "Invalid or expired token" });
      }
      req.user = user;
      return next();
    })
    .catch(next);
}

function authorizeRoles(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ status: "error", message: "Insufficient permissions" });
    }
    return next();
  };
}

module.exports = { authenticate, authorizeRoles, getJwtSecret };
