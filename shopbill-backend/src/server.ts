import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./db.js";
import { migrate } from "./scripts/migrate.js";

async function main() {
  await migrate(); // idempotent: only applies migrations that have not run yet
  const app = createApp();
  const server = app.listen(config.port, () => {
    console.log(`ShopBill API listening on http://localhost:${config.port}/api`);
  });

  const shutdown = (signal: string) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((e) => {
  console.error("Failed to start:", e);
  process.exit(1);
});
