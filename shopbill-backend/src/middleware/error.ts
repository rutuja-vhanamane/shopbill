import type { ErrorRequestHandler, RequestHandler } from "express";
import { ApiError } from "../errors.js";
import { config } from "../config.js";

export const notFound: RequestHandler = (_req, _res, next) => next(new ApiError(404, "Route not found"));

// The frontend reads `message` from the JSON body.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ApiError) {
    res.status(err.status).json({ message: err.message });
    return;
  }
  // body-parser errors (malformed JSON, payload too large)
  if (typeof err?.status === "number" && err.status >= 400 && err.status < 500 && err.type) {
    res.status(err.status).json({ message: err.type === "entity.parse.failed" ? "Invalid JSON body" : "Invalid request body" });
    return;
  }
  // Postgres: CHECK / FK / unique violations that slipped past validation
  if (err?.code === "23514") {
    res.status(400).json({ message: "Value is out of the allowed range" });
    return;
  }
  if (!config.isTest) console.error(err);
  // never leak internals (SQL, stack traces) to the client
  res.status(500).json({ message: "Something went wrong on our side" });
};
