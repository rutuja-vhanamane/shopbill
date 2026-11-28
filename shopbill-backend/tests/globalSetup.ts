export async function setup() {
  process.env.NODE_ENV = "test";
  process.env.TEST_DATABASE_URL ??= "postgres://shopbill:shopbill@localhost:5432/shopbill_test";

  const dbName = new URL(process.env.TEST_DATABASE_URL).pathname.slice(1);
  if (!dbName.endsWith("_test")) {
    throw new Error(`Refusing to run tests against "${dbName}". The test database name must end with _test.`);
  }

  const { migrate } = await import("../src/scripts/migrate.js");
  const { pool } = await import("../src/db.js");
  await migrate(false);
  await pool.end();
}
