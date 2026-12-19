function scopeForUser(user) {
  if (user.role === "Admin") return {};
  if (user.role === "Reporter") return { reporter: user._id };
  return { assignedEngineer: user._id };
}

module.exports = { scopeForUser };
