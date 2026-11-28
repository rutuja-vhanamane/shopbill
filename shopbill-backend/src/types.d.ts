declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth. shopId scopes every query to the caller's own shop. */
      auth?: { userId: string; shopId: string };
    }
  }
}

export {};
