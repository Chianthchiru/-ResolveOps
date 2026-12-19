const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");

const roles = ["Admin", "IT Support Engineer", "Reporter"];

const userSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    trim: true,
    minlength: 2,
    maxlength: 100,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
    maxlength: 254,
  },
  passwordHash: {
    type: String,
    required: true,
    select: false,
  },
  role: {
    type: String,
    enum: roles,
    default: "Reporter",
    required: true,
  },
  specializations: {
    type: [{ type: String, trim: true, maxlength: 60 }],
    default: [],
  },
}, {
  timestamps: true,
  toJSON: {
    transform(document, result) {
      delete result.passwordHash;
      delete result.__v;
      return result;
    },
  },
});

userSchema.pre("save", async function hashPassword() {
  if (this.isModified("passwordHash")) {
    this.passwordHash = await bcrypt.hash(this.passwordHash, 12);
  }
});

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

module.exports = mongoose.models.User || mongoose.model("User", userSchema);
