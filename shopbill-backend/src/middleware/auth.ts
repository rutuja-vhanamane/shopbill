import type { RequestHandler } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { ApiError } from "../errors.js";

interface TokenPayload {
  sub: string;
  shopId: string;
}

export const signToken = (userId: string, shopId: string) =>
  jwt.sign({ sub: userId, shopId } satisfies TokenPayload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
    algorithm: "HS256",
  });

export const requireAuth: RequestHandler = (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) return next(new ApiError(401, "Unauthorized"));
  try {
    const payload = jwt.verify(header.slice(7), config.jwtSecret, { algorithms: ["HS256"] }) as TokenPayload;
    if (!payload.sub || !payload.shopId) throw new Error("bad payload");
    req.auth = { userId: payload.sub, shopId: payload.shopId };
    next();
  } catch {
    next(new ApiError(401, "Unauthorized"));
  }
};
