import pg from "pg";
import { config } from "./config.js";

// pg returns numeric (1700) and bigint (20) as strings to avoid precision loss.
// Our money columns are numeric(12,2) - far inside the safe range of a JS number - so parse them.
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

export const pool = new pg.Pool({
  connectionString: process.env.NODE_ENV === "test" && process.env.TEST_DATABASE_URL
    ? process.env.TEST_DATABASE_URL
    : config.databaseUrl,
  max: 10,
  idleTimeoutMillis: 30_000,
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error", err);
});

export type Queryable = Pick<pg.PoolClient, "query">;

/**
 * Runs `fn` inside a single database transaction.
 * Commits if it resolves, rolls back if it throws - so a bill and its stock deduction
 * either both happen or neither does.
 */
export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      /* connection already broken - original error is more useful */
    }
    throw err;
  } finally {
    client.release();
  }
}
