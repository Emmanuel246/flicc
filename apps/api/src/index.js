const http = require("http");
const app = require("./app");
const config = require("./config");
const db = require("./db/mongo");
const eventFeed = require("./feed/ws-feed");
const { getChainClient } = require("./chain");
const fundingSweeper = require("./services/funding-sweeper");
const fs = require("fs");
const path = require("path");

async function startServer() {
  // Connect to DB
  await db.connect();
  fundingSweeper.start();

  // Initialize demo data
  const demoCardsPath = path.resolve(__dirname, "../../../packages/shared/fixtures/demo-cards.json");
  if (fs.existsSync(demoCardsPath)) {
    try {
      const demoCards = JSON.parse(fs.readFileSync(demoCardsPath, "utf-8"));
      const chainClient = getChainClient();
      if (chainClient.reset) {
        chainClient.reset(demoCards);
        console.log(`Loaded ${demoCards.length} demo cards into mock chain client.`);
      } else {
        console.log("Real chain mode: card and merchant state is read from devnet; fixtures are not applied.");
      }
    } catch (err) {
      console.warn("Could not load demo-cards fixture:", err.message);
    }
  }

  const server = http.createServer(app);

  // Attach WebSocket feed on /feed
  eventFeed.attach(server);

  server.listen(config.PORT, "0.0.0.0", () => {
    console.log(`===============================================`);
    console.log(`  Flicc API server running on port ${config.PORT}`);
    console.log(`  Chain Mode: ${config.CHAIN_MODE}`);
    console.log(`  REST API:   http://localhost:${config.PORT}/api`);
    console.log(`  WS Feed:    ws://localhost:${config.PORT}/feed`);
    console.log(`===============================================`);
  });

  return server;
}

if (require.main === module) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

module.exports = { startServer };
