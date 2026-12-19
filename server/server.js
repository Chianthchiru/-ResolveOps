const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = require("./app");
const connectDatabase = require("./config/db");

const port = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDatabase();

  app.listen(port, () => {
    console.log(`ResolveOps API listening on port ${port}`);
  });
}

startServer().catch((error) => {
  console.error(`ResolveOps API startup failed: ${error.message}`);
  process.exitCode = 1;
});
