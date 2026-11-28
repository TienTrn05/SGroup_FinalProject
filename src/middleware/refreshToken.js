import { UnauthorizedError } from "../core/error.response.js";
import { readRefreshCookie } from "../utils/refreshCookie.js";

export const requireRefreshToken = (req, res, next) => {
  const refreshToken = readRefreshCookie(req);
  if (!refreshToken) {
    return next(new UnauthorizedError("Refresh token cookie is required"));
  }

  req.refreshToken = refreshToken;
  return next();
};
