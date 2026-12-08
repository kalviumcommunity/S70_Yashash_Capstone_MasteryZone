const fs = require("fs");
const os = require("os");
const path = require("path");
const { MongoMemoryServer } = require("mongodb-memory-server");

async function main() {
  const dbPath = path.join(os.homedir(), ".masteryzone-mongodb-data");
  fs.mkdirSync(dbPath, { recursive: true });

  console.log(`🚀 Starting local MongoDB (WiredTiger) at 127.0.0.1:27017 (dbPath: ${dbPath})...`);
  const mongod = await MongoMemoryServer.create({
    instance: {
      port: 27017,
      ip: "127.0.0.1",
      dbName: "masteryzone",
      dbPath,
      storageEngine: "wiredTiger",
    },
  });

  console.log(`✅ Local MongoDB ready: ${mongod.getUri()}masteryzone`);

  const shutdown = async (signal) => {
    console.log(`\n🛑 Stopping local MongoDB (${signal})...`);
    try {
      await mongod.stop();
    } catch {}
    process.exit(0);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("❌ Failed to start local MongoDB:", err);
  process.exit(1);
});
