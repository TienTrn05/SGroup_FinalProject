import { parse } from "cookie";
import { config } from "../config/env.config.js";

export const REFRESH_COOKIE_NAME = "refreshToken";

const cookieOptions = () => ({
  httpOnly: true,
  secure: config.app.nodeEnv === "production",
  sameSite: "strict",
  path: "/auth",
});

export const readRefreshCookie = (req) =>
  parse(req.headers.cookie ?? "")[REFRESH_COOKIE_NAME];

export const setRefreshCookie = (res, refreshToken) => {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...cookieOptions(),
    maxAge: config.jwt.refreshExpiresIn * 1000,
  });
};

export const clearRefreshCookie = (res) => {
  res.clearCookie(REFRESH_COOKIE_NAME, cookieOptions());
};
