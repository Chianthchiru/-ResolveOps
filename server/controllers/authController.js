const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { getJwtSecret } = require("../middleware/auth");

function createToken(user) {
  return jwt.sign(
    { sub: user.id },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || "1d" },
  );
}

function respondWithUser(res, user, status = 200) {
  return res.status(status).json({
    status: "success",
    data: {
      user: user.toJSON(),
      token: createToken(user),
    },
  });
}

async function register(req, res, next) {
  try {
    const user = await User.create({
      name: req.body.name,
      email: req.body.email,
      passwordHash: req.body.password,
      role: "Reporter",
    });
    return respondWithUser(res, user, 201);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ status: "error", message: "An account with this email already exists" });
    }
    return next(error);
  }
}

async function login(req, res, next) {
  try {
    const user = await User.findOne({ email: req.body.email }).select("+passwordHash");
    if (!user || !(await user.comparePassword(req.body.password))) {
      return res.status(401).json({ status: "error", message: "Invalid email or password" });
    }
    return respondWithUser(res, user);
  } catch (error) {
    return next(error);
  }
}

function currentUser(req, res) {
  return res.status(200).json({
    status: "success",
    data: { user: req.user.toJSON() },
  });
}

module.exports = { currentUser, login, register };
