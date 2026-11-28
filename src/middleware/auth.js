import { UnauthorizedError, ForbiddenError } from "../core/error.response.js";
import authService from "../service/auth.service.js";

export const requireAuth = (req, res, next) => {
  const match = /^Bearer ([^\s]+)$/i.exec(req.headers.authorization ?? "");

  if (!match) {
    return next(new UnauthorizedError("Bearer access token is required"));
  }

  try {
    const { id, role, sessionId } = authService.authenticateAccessToken(match[1]);

    req.userId = id;
    req.user = { id, role };
    req.sessionId = sessionId;
    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireActiveSession = async (req, res, next) => {
  if (!req.user || !req.sessionId) {
    return next(new UnauthorizedError());
  }

  try {
    req.user = await authService.authenticateSession(req.sessionId, req.userId);
    return next();
  } catch (error) {
    return next(error);
  }
};

export const requireRole = (role) => (req, res, next) => {
  if (!req.user) {
    return next(new UnauthorizedError());
  }

  if (req.user.role !== role) {
    return next(new ForbiddenError("You do not have permission"));
  }

  return next();
};
