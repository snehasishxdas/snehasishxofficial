const {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual
} = require("node:crypto");
const { sendJson } = require("./http");

const cookieName = "portfolio_admin_session";
const sessionLifetimeSeconds = 8 * 60 * 60;
const rateLimitWindowMs = 15 * 60 * 1000;
const maxLoginAttempts = 5;
const attemptsByAddress = new Map();

function getCredentials() {
  const password = process.env.ADMIN_PASSWORD;
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!password || !secret || Buffer.byteLength(secret) < 32) {
    throw new Error("Admin authentication is not configured. Set ADMIN_PASSWORD and an ADMIN_SESSION_SECRET of at least 32 characters.");
  }
  return { password, secret };
}

function safeEqual(left, right) {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function sessionCookie(value, maxAge, secure) {
  return `${cookieName}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

function isSecureRequest(request) {
  const forwardedProtocol = request.headers["x-forwarded-proto"];
  return request.socket.encrypted === true || (typeof forwardedProtocol === "string" && forwardedProtocol.split(",")[0].trim() === "https");
}

function createSession(secret, request) {
  const expiresAt = Math.floor(Date.now() / 1000) + sessionLifetimeSeconds;
  const payload = Buffer.from(JSON.stringify({
    expiresAt,
    nonce: randomBytes(32).toString("base64url")
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return sessionCookie(`${payload}.${signature}`, sessionLifetimeSeconds, isSecureRequest(request));
}

function readCookie(request) {
  const cookies = request.headers.cookie || "";
  for (const cookie of cookies.split(";")) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) continue;
    return cookie.slice(separator + 1).trim();
  }
  return "";
}

function hasValidSession(request) {
  const { secret } = getCredentials();
  const [payload, signature, extra] = readCookie(request).split(".");
  if (!payload || !signature || extra) return false;

  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return false;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return false;

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const now = Math.floor(Date.now() / 1000);
    return Number.isInteger(session.expiresAt) && session.expiresAt > now && session.expiresAt <= now + sessionLifetimeSeconds;
  } catch {
    return false;
  }
}

function requireAdmin(request, response) {
  if (hasValidSession(request)) return true;
  sendJson(response, 401, { error: "Please sign in to manage portfolio content." });
  return false;
}

function addressKey(request) {
  const forwarded = request.headers["x-forwarded-for"];
  return (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0])?.trim()
    || request.socket.remoteAddress
    || "unknown";
}

function currentAttempts(address, now) {
  const recent = (attemptsByAddress.get(address) || []).filter(timestamp => now - timestamp < rateLimitWindowMs);
  attemptsByAddress.set(address, recent);
  return recent;
}

function login(request, response, password) {
  const { password: expectedPassword, secret } = getCredentials();
  const address = addressKey(request);
  const now = Date.now();
  const recent = currentAttempts(address, now);
  if (recent.length >= maxLoginAttempts) {
    sendJson(response, 429, { error: "Too many sign-in attempts. Try again later." }, {
      "Retry-After": String(Math.ceil((rateLimitWindowMs - (now - recent[0])) / 1000))
    });
    return;
  }

  if (typeof password !== "string" || !safeEqual(password, expectedPassword)) {
    recent.push(now);
    attemptsByAddress.set(address, recent);
    if (attemptsByAddress.size > 5000) {
      while (attemptsByAddress.size > 5000) attemptsByAddress.delete(attemptsByAddress.keys().next().value);
    }
    sendJson(response, 401, { error: "Incorrect password." });
    return;
  }

  attemptsByAddress.delete(address);
  const cookie = createSession(secret, request);
  response.setHeader("Set-Cookie", cookie);
  sendJson(response, 200, { ok: true });
}

function logout(request, response) {
  response.setHeader("Set-Cookie", sessionCookie("", 0, isSecureRequest(request)));
  sendJson(response, 200, { ok: true });
}

module.exports = { getCredentials, hasValidSession, login, logout, requireAdmin };
