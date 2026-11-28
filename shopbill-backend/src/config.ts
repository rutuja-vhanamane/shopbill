import "dotenv/config";

const env = process.env;
const isProd = env.NODE_ENV === "production";

if (isProd && (!env.JWT_SECRET || env.JWT_SECRET.length < 32)) {
  throw new Error("JWT_SECRET must be set to a random string of at least 32 characters in production");
}

export const config = {
  isProd,
  isTest: env.NODE_ENV === "test",
  port: Number(env.PORT ?? 5000),
  databaseUrl: env.DATABASE_URL ?? "postgres://shopbill:shopbill@localhost:5432/shopbill",
  jwtSecret: env.JWT_SECRET ?? "dev-only-secret-do-not-use-in-production",
  jwtExpiresIn: "7d" as const,
  corsOrigins: (env.CORS_ORIGIN ?? "http://localhost:5173").split(",").map((s) => s.trim()).filter(Boolean),
  timezone: env.APP_TIMEZONE ?? "Asia/Kolkata",
  bcryptRounds: env.NODE_ENV === "test" ? 4 : 10,
};
