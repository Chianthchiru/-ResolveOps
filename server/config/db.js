const mongoose = require("mongoose");

async function connectDatabase() {
  const { MONGODB_URI } = process.env;
  if (!MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }

  try {
    await mongoose.connect(MONGODB_URI);
    await Promise.all([
      mongoose.model("User").init(),
      mongoose.model("Notification").init(),
    ]);
    console.log("MongoDB connected");
  } catch (error) {
    const reason = error.code ? `${error.name} (${error.code})` : error.name;
    console.error(`MongoDB connection failed: ${reason}`);
    throw new Error("Unable to connect to MongoDB");
  }
}

module.exports = connectDatabase;
