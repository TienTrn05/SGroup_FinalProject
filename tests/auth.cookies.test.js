import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac } from "node:crypto";

// Configure before importing the app; these tests never connect to PostgreSQL/R2.
process.env.NODE_ENV = "test";
process.env.DATABASE_URL = "postgresql://unused:unused@127.0.0.1:1/unused";
process.env.JWT_SECRET = "test-access-secret-at-least-32-bytes-long";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-at-least-32-bytes-long";
process.env.JWT_EXPIRES_IN = "300";
process.env.JWT_REFRESH_EXPIRES_IN = "604800";

const { default: app } = await import("../src/app.js");
const { default: defaultAuthService, AuthService } = await import("../src/service/auth.service.js");
const { config } = await import("../src/config/env.config.js");
const { hashPassword } = await import("../src/utils/passwordhelper.js");
const { signToken, verifyTokenPayload } = await import("../src/utils/jwt.helper.js");
const { readRefreshCookie } = await import("../src/utils/refreshCookie.js");
const { default: classesRepository } = await import("../src/repository/classes.repository.js");
const { default: usersService } = await import("../src/service/users.service.js");

const credentials = { email: "cookie-test@example.com", password: "TestPassword123!" };
const publicUser = { id: 7, name: "Cookie Test", email: credentials.email, role: "MEMBER" };
const user = { ...publicUser, password_hash: await hashPassword(credentials.password) };

async function fixture(t) {
  const sessions = new Map();
  const users = new Map([[user.id, { ...publicUser }]]);
  const usersRepository = {
    async findByEmail(email) {
      const currentUser = users.get(user.id);
      return email === user.email && currentUser
        ? { ...currentUser, password_hash: user.password_hash } : null;
    },
    findById: t.mock.fn(async id => users.get(id) ?? null),
  };
  const authSessionsRepository = {
    async create({ id, userId, expiresAt }) {
      sessions.set(id, { id, user_id: userId, expires_at: expiresAt, revoked_at: null });
    },
    findActive: t.mock.fn(async (id, userId) => {
      const session = sessions.get(id);
      return session && session.user_id === userId && !session.revoked_at &&
        session.expires_at > new Date() ? session : null;
    }),
    async revoke(id, userId) {
      const session = sessions.get(id);
      if (session?.user_id === userId && !session.revoked_at) {
        session.revoked_at = new Date();
      }
    },
  };
  const service = new AuthService({
    usersService: {},
    usersRepository,
    authSessionsRepository,
  });
  for (const method of ["login", "getMe", "refresh", "logout", "authenticateAccessToken", "authenticateSession"]) {
    t.mock.method(defaultAuthService, method, service[method].bind(service));
  }

  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.closeAllConnections();
    server.close(error => error ? reject(error) : resolve());
  }));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  async function request(path, { method = "POST", body, cookie, accessToken } = {}) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (cookie !== undefined) headers.Cookie = cookie;
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    const response = await fetch(baseUrl + path, {
      method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }
  async function login() {
    const response = await request("/auth/login", { body: credentials });
    assert.equal(response.status, 200);
    const cookie = response.headers.getSetCookie()[0].split(";")[0];
    return { ...response, cookie, accessToken: response.body.data.accessToken };
  }
  return { request, login, sessions, users, usersRepository, authSessionsRepository, service };
}

test("login sends refresh token only in an HttpOnly cookie with the configured lifetime", async t => {
  const { login } = await fixture(t);
  const result = await login();
  assert.deepEqual(result.body.data.user, publicUser);
  assert.equal(typeof result.accessToken, "string");
  assert.equal(Object.hasOwn(result.body.data, "refreshToken"), false);
  assert.equal(Object.hasOwn(result.body.data.user, "password_hash"), false);
  const header = result.headers.getSetCookie()[0];
  assert.match(header, /^refreshToken=/);
  assert.match(header, /; HttpOnly/);
  assert.match(header, /; SameSite=Strict/);
  assert.match(header, /; Path=\/auth(?:;|$)/);
  assert.match(header, /; Max-Age=604800(?:;|$)/);
  assert.doesNotMatch(header, /; Secure/);
  const token = readRefreshCookie({ headers: { cookie: result.cookie } });
  const refreshClaims = verifyTokenPayload(token, "refresh");
  const accessClaims = verifyTokenPayload(result.accessToken, "access");
  assert.equal(refreshClaims.sub, String(user.id));
  assert.equal(Object.hasOwn(refreshClaims, "role"), false);
  assert.equal(accessClaims.role, publicUser.role);
  assert.equal(accessClaims.sid, refreshClaims.sid);
  assert.equal(accessClaims.exp - accessClaims.iat, 300);
});

test("refresh accepts a cookie with no body or {}, returns a working access token without extending the cookie", async t => {
  const { login, request } = await fixture(t);
  const { cookie } = await login();
  for (const body of [undefined, {}]) {
    const result = await request("/auth/refresh", { cookie, body });
    assert.equal(result.status, 200);
    assert.deepEqual(Object.keys(result.body.data), ["accessToken"]);
    assert.deepEqual(result.headers.getSetCookie(), []);
    const me = await request("/auth/me", { method: "GET", accessToken: result.body.data.accessToken });
    assert.equal(me.status, 200);
    assert.equal(me.body.data.id, user.id);
  }
});

test("refresh/logout require the cookie and reject the old body-token contract", async t => {
  const { login, request } = await fixture(t);
  const { cookie } = await login();
  const refreshToken = readRefreshCookie({ headers: { cookie } });
  for (const path of ["/auth/refresh", "/auth/logout"]) {
    assert.equal((await request(path)).status, 401);
    assert.equal((await request(path, { cookie: "refreshToken=" })).status, 401);
    assert.equal((await request(path, { body: { refreshToken } })).status, 400);
    for (const body of [{ refreshToken }, { other: true }, []]) {
      assert.equal((await request(path, { cookie, body })).status, 400);
    }
  }
  assert.equal((await request("/auth/refresh", { cookie })).status, 200);
});

test("invalid, tampered, expired and wrong-type cookies cannot refresh or log out", async t => {
  const { login, request } = await fixture(t);
  const { cookie, accessToken } = await login();
  const refreshToken = readRefreshCookie({ headers: { cookie } });
  const expiredToken = signToken(user.id, "refresh");
  const originalNow = Date.now;
  for (const path of ["/auth/refresh", "/auth/logout"]) {
    for (const token of ["broken", "%E0%A4%A", `${refreshToken}x`, accessToken]) {
      assert.equal((await request(path, { cookie: `other=value; refreshToken=${token}` })).status, 401);
    }
  }
  t.mock.method(Date, "now", () => originalNow() + (config.jwt.refreshExpiresIn + 1) * 1000);
  for (const path of ["/auth/refresh", "/auth/logout"]) {
    assert.equal((await request(path, { cookie: `refreshToken=${expiredToken}` })).status, 401);
  }
});

test("logout blocks refresh for only that session; issued access tokens work until expiry", async t => {
  const { login, request, sessions } = await fixture(t);
  const first = await login();
  const second = await login();
  const refreshed = await request("/auth/refresh", { cookie: first.cookie });
  const logout = await request("/auth/logout", { cookie: first.cookie });
  assert.equal(logout.status, 200);
  assert.equal(Object.hasOwn(logout.body, "data"), false);
  const clearHeader = logout.headers.getSetCookie()[0];
  assert.match(clearHeader, /^refreshToken=;/);
  assert.match(clearHeader, /; Path=\/auth(?:;|$)/);
  assert.match(clearHeader, /; HttpOnly/);
  assert.match(clearHeader, /; SameSite=Strict/);
  assert.match(clearHeader, /; Expires=Thu, 01 Jan 1970/);
  for (const accessToken of [first.accessToken, refreshed.body.data.accessToken]) {
    assert.equal((await request("/auth/me", { method: "GET", accessToken })).status, 200);
    assert.equal((await request("/users", { method: "GET", accessToken })).status, 401);
  }
  assert.equal((await request("/auth/refresh", { cookie: first.cookie })).status, 401);
  assert.equal((await request("/auth/refresh", { cookie: second.cookie })).status, 200);
  assert.equal([...sessions.values()].filter(session => session.revoked_at).length, 1);
  // A replay with the original, still valid cookie is idempotent.
  assert.equal((await request("/auth/logout", { cookie: first.cookie })).status, 200);
  // A browser with the cookie removed now has no refresh credential.
  assert.equal((await request("/auth/logout")).status, 401);
  const originalNow = Date.now;
  t.mock.method(Date, "now", () => originalNow() + config.jwt.accessExpiresIn * 1000);
  for (const accessToken of [first.accessToken, refreshed.body.data.accessToken]) {
    assert.equal((await request("/auth/me", { method: "GET", accessToken })).status, 401);
  }
});

test("logout works when the access token has expired but the refresh session is active", async t => {
  const { login, request } = await fixture(t);
  const { cookie, accessToken } = await login();
  const originalNow = Date.now;
  t.mock.method(Date, "now", () => originalNow() + (config.jwt.accessExpiresIn + 1) * 1000);
  assert.equal((await request("/auth/me", { method: "GET", accessToken })).status, 401);
  assert.equal((await request("/auth/logout", { cookie })).status, 200);
});

test("production sets and clears Secure cookies with matching scope", async t => {
  const { login, request } = await fixture(t);
  const previous = config.app.nodeEnv;
  config.app.nodeEnv = "production";
  t.after(() => { config.app.nodeEnv = previous; });
  const { cookie, headers } = await login();
  assert.match(headers.getSetCookie()[0], /; Secure/);
  const logout = await request("/auth/logout", { cookie });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.getSetCookie()[0], /; Secure/);
});

test("failed login does not issue a cookie", async t => {
  const { request } = await fixture(t);
  const result = await request("/auth/login", { body: { ...credentials, password: "WrongPassword123!" } });
  assert.equal(result.status, 401);
  assert.deepEqual(result.headers.getSetCookie(), []);
});

test("ordinary HTTP authentication does not read sessions or users from a repository", async t => {
  const { login, request, sessions, users, usersRepository, authSessionsRepository } = await fixture(t);
  const { accessToken } = await login();
  const listClasses = t.mock.method(classesRepository, "findAllForUser", async principal => {
    assert.deepEqual(principal, { id: user.id, role: publicUser.role });
    return [];
  });
  // Authentication remains local even when there is no session or user record.
  sessions.clear();
  users.clear();
  const response = await request("/classes", { method: "GET", accessToken });
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.data, []);
  assert.equal(listClasses.mock.callCount(), 1);
  assert.equal(usersRepository.findById.mock.callCount(), 0);
  assert.equal(authSessionsRepository.findActive.mock.callCount(), 0);
});

test("me reads current profile once without a session lookup", async t => {
  const { login, request, users, usersRepository, authSessionsRepository } = await fixture(t);
  const { accessToken } = await login();
  users.get(user.id).name = "Updated profile";
  const response = await request("/auth/me", { method: "GET", accessToken });
  assert.equal(response.status, 200);
  assert.equal(response.body.data.name, "Updated profile");
  assert.equal(usersRepository.findById.mock.callCount(), 1);
  assert.equal(authSessionsRepository.findActive.mock.callCount(), 0);
});

test("refresh reads the active session and current role without extending the session", async t => {
  const { login, request, users, sessions, usersRepository, authSessionsRepository } = await fixture(t);
  const { accessToken, cookie } = await login();
  const { sid } = verifyTokenPayload(accessToken, "access");
  const expiresAt = sessions.get(sid).expires_at.getTime();
  users.get(user.id).role = "ADMIN";
  const response = await request("/auth/refresh", { cookie });
  assert.equal(response.status, 200);
  const claims = verifyTokenPayload(response.body.data.accessToken, "access");
  assert.equal(claims.role, "ADMIN");
  assert.equal(claims.sid, sid);
  assert.equal(claims.exp - claims.iat, 300);
  assert.equal(sessions.get(sid).expires_at.getTime(), expiresAt);
  assert.equal(usersRepository.findById.mock.callCount(), 1);
  assert.equal(authSessionsRepository.findActive.mock.callCount(), 1);
});

test("refresh rejects missing, expired and revoked sessions and deleted users", async t => {
  const { login, request, sessions, users } = await fixture(t);
  for (const state of ["missing", "expired", "revoked", "deleted-user"]) {
    const { cookie, accessToken } = await login();
    const { sid } = verifyTokenPayload(accessToken, "access");
    const session = sessions.get(sid);
    if (state === "missing") sessions.delete(sid);
    if (state === "expired") session.expires_at = new Date(Date.now() - 1000);
    if (state === "revoked") session.revoked_at = new Date();
    if (state === "deleted-user") users.delete(user.id);
    assert.equal((await request("/auth/refresh", { cookie })).status, 401, state);
  }
});

test("sensitive routes check the current database role rather than stale token claims", async t => {
  const { login, request, users } = await fixture(t);
  const listUsers = t.mock.method(usersService, "getAllUsers", async () => [publicUser]);
  users.get(user.id).role = "ADMIN";
  const { accessToken } = await login();
  assert.equal((await request("/users", { method: "GET", accessToken })).status, 200);
  users.get(user.id).role = "MEMBER";
  assert.equal(verifyTokenPayload(accessToken, "access").role, "ADMIN");
  for (const [method, path] of sensitiveRoutes) {
    assert.equal((await request(path, { method, accessToken })).status, 403, `${method} ${path}`);
  }
  assert.equal(listUsers.mock.callCount(), 1);
});

test("sensitive routes reject revoked sessions immediately, even with unexpired admin tokens", async t => {
  const { login, request, users, sessions } = await fixture(t);
  users.get(user.id).role = "ADMIN";
  const { accessToken, cookie } = await login();
  assert.equal((await request("/auth/logout", { cookie })).status, 200);
  for (const [method, path] of sensitiveRoutes) {
    assert.equal((await request(path, { method, accessToken })).status, 401, `${method} ${path}`);
  }
  const session = sessions.get(verifyTokenPayload(accessToken, "access").sid);
  session.revoked_at = null;
  session.expires_at = new Date(Date.now() - 1000);
  assert.equal((await request("/users", { method: "GET", accessToken })).status, 401);
});

test("deleted users cannot access their profile, sensitive routes or refresh", async t => {
  const { login, request, users } = await fixture(t);
  users.get(user.id).role = "ADMIN";
  const { accessToken, cookie } = await login();
  users.delete(user.id);
  assert.equal((await request("/auth/me", { method: "GET", accessToken })).status, 401);
  assert.equal((await request("/users", { method: "GET", accessToken })).status, 401);
  assert.equal((await request("/auth/refresh", { cookie })).status, 401);
});

test("sensitive routes accept the current role even when an older token says MEMBER", async t => {
  const { login, request, users } = await fixture(t);
  t.mock.method(usersService, "getAllUsers", async () => [publicUser]);
  const { accessToken } = await login();
  users.get(user.id).role = "ADMIN";
  assert.equal((await request("/users", { method: "GET", accessToken })).status, 200);
});

const sensitiveRoutes = [
  ["GET", "/users"],
  ["GET", "/users/7"],
  ["POST", "/users"],
  ["PATCH", "/users/7"],
  ["DELETE", "/users/7"],
  ["POST", "/classes"],
  ["PATCH", "/classes/1"],
  ["DELETE", "/classes/1"],
  ["POST", "/classes/1/members"],
  ["DELETE", "/classes/1/members/7"],
];

test("access authentication rejects missing/invalid roles, tampering, wrong token types and expired tokens without DB reads", async t => {
  const { login, request, usersRepository, authSessionsRepository } = await fixture(t);
  const { accessToken, cookie } = await login();
  const [header, payload] = accessToken.split(".");
  for (const role of [undefined, null, "OWNER", "admin", ["ADMIN"], {}, 0]) {
    const claims = { ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")), role };
    const input = `${header}.${Buffer.from(JSON.stringify(claims)).toString("base64url")}`;
    const signature = createHmac("sha256", config.jwt.accessSecret).update(input).digest("base64url");
    const token = `${input}.${signature}`;
    assert.equal((await request("/auth/me", { method: "GET", accessToken: token })).status, 401);
  }
  const changedPayload = Buffer.from(JSON.stringify({
    ...JSON.parse(Buffer.from(payload, "base64url").toString("utf8")), role: "ADMIN",
  })).toString("base64url");
  const tampered = `${header}.${changedPayload}.${accessToken.split(".")[2]}`;
  for (const token of ["broken", tampered, readRefreshCookie({ headers: { cookie } })]) {
    assert.equal((await request("/auth/me", { method: "GET", accessToken: token })).status, 401);
  }
  assert.equal((await request("/auth/me", { method: "GET" })).status, 401);
  const originalNow = Date.now;
  t.mock.method(Date, "now", () => originalNow() + config.jwt.accessExpiresIn * 1000);
  assert.equal((await request("/auth/me", { method: "GET", accessToken })).status, 401);
  assert.equal(usersRepository.findById.mock.callCount(), 0);
  assert.equal(authSessionsRepository.findActive.mock.callCount(), 0);
});
