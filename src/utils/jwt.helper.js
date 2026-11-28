import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { config } from "../config/env.config.js";
import { UnauthorizedError } from "../core/error.response.js";

const lifetimeFor = (type) => {
  const lifetime =
    type === "access"
      ? config.jwt.accessExpiresIn
      : config.jwt.refreshExpiresIn;

  if (!Number.isInteger(lifetime) || lifetime <= 0) {
    throw new Error("Invalid JWT expiration config");
  }

  return lifetime;
};

const secretFor = (type) => {
  const secret =
    type === "access" ? config.jwt.accessSecret : config.jwt.refreshSecret;

  if (!secret || Buffer.byteLength(secret) < 32) {
    const name =
      type === "access"
        ? "JWT_SECRET (or JWT_ACCESS_SECRET)"
        : "JWT_REFRESH_SECRET";

    throw new Error(`${name} must contain at least 32 bytes`);
  }

  return secret;
};

export const checkTokenConfig = () => {
  secretFor("access");
  secretFor("refresh");
  lifetimeFor("access");
  lifetimeFor("refresh");

  if (config.jwt.accessSecret === config.jwt.refreshSecret) {
    throw new Error("JWT access and refresh secrets must differ");
  }
};

const signature = (input, secret) =>
  createHmac("sha256", secret).update(input).digest();

const isValidRole = (role) => role === "ADMIN" || role === "MEMBER";

export const signToken = (userId, type, sessionId = randomUUID(), role) => {
  if (type !== "access" && type !== "refresh") {
    throw new Error("Invalid token type");
  }

  if (type === "access" && !isValidRole(role)) {
    throw new Error("Invalid access token role");
  }

  const now = Math.floor(Date.now() / 1000);
  const lifetime = lifetimeFor(type);

  const header = Buffer.from(
    JSON.stringify({
      alg: "HS256",
      typ: "JWT",
    }),
  ).toString("base64url");

  const payload = Buffer.from(
    JSON.stringify({
      sub: String(userId),
      sid: sessionId,
      type,
      ...(type === "access" ? { role } : {}),
      iat: now,
      exp: now + lifetime,
      jti: randomUUID(),
    }),
  ).toString("base64url");

  const input = `${header}.${payload}`;

  return `${input}.${signature(input, secretFor(type)).toString("base64url")}`;
};

export const verifyTokenPayload = (token, type) => {
  if ((type !== "access" && type !== "refresh") || typeof token !== "string") {
    throw new UnauthorizedError("Invalid or expired token");
  }

  const parts = token.split(".");

  if (
    parts.length !== 3 ||
    parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))
  ) {
    throw new UnauthorizedError("Invalid or expired token");
  }

  const [headerPart, payloadPart, signaturePart] = parts;
  const input = `${headerPart}.${payloadPart}`;

  const expected = signature(input, secretFor(type));
  const actual = Buffer.from(signaturePart, "base64url");

  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    throw new UnauthorizedError("Invalid or expired token");
  }

  try {
    const header = JSON.parse(
      Buffer.from(headerPart, "base64url").toString("utf8"),
    );

    const payload = JSON.parse(
      Buffer.from(payloadPart, "base64url").toString("utf8"),
    );

    const now = Math.floor(Date.now() / 1000);
    const lifetime = lifetimeFor(type);

    if (
      header.alg !== "HS256" ||
      header.typ !== "JWT" ||
      payload.type !== type ||
      (type === "access" && !isValidRole(payload.role)) ||
      !/^[1-9]\d*$/.test(payload.sub) ||
      !Number.isSafeInteger(Number(payload.sub)) ||
      typeof payload.sid !== "string" ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(payload.sid) ||
      !Number.isInteger(payload.iat) ||
      payload.iat > now ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now ||
      payload.exp - payload.iat !== lifetime
    ) {
      throw new Error("Invalid claims");
    }

    return payload;
  } catch {
    throw new UnauthorizedError("Invalid or expired token");
  }
};

// Preserve the user ID interface for callers that only need token verification.
export const verifyToken = (token, type) =>
  Number(verifyTokenPayload(token, type).sub);
