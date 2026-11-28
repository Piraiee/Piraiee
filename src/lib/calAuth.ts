const COOKIE_NAME = "piraiee_cal_access";
const SESSION_TTL_SECONDS = 60 * 60 * 12;
const INVITE_TOKEN_HASH = "7809f169da41afaceac8018341745d0d641aeaa42cd89c04469aeb97191dbd92";
const SHORT_INVITE_TOKEN_HASH = "2627924b25eb5b13a6d41493b0b9d990e90f857c3f154363a95de9cda3d4ec61";

export function getCalCookieName() {
  return COOKIE_NAME;
}

export async function createCalSession(secret: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = String(expiresAt);
  const signature = await sign(payload, secret);
  return `${payload}.${signature}`;
}

export async function isValidCalSession(value: string | undefined, secret: string) {
  if (!value || !secret) return false;

  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra || !/^\d+$/.test(payload)) return false;
  if (Number(payload) <= Math.floor(Date.now() / 1000)) return false;

  const expected = await sign(payload, secret);
  return timingSafeEqual(signature, expected);
}

export function calCookieOptions(hostname = "") {
  const options = {
    httpOnly: true,
    maxAge: SESSION_TTL_SECONDS,
    path: "/cal",
    sameSite: "strict" as const,
    secure: true
  };

  return hostname === "piraiee.com" || hostname.endsWith(".piraiee.com")
    ? { ...options, domain: ".piraiee.com" }
    : options;
}

export async function isValidCalInviteToken(value: string | null) {
  return isValidTokenHash(value, INVITE_TOKEN_HASH);
}

export async function isValidShortCalInviteToken(value: string | undefined) {
  return isValidTokenHash(value || null, SHORT_INVITE_TOKEN_HASH);
}

async function isValidTokenHash(value: string | null, expectedHash: string) {
  if (!value || value.length > 128) return false;

  const encoded = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", encoded);
  const actual = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

  return timingSafeEqual(actual, expectedHash);
}

export function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

async function sign(payload: string, secret: string) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(payload));
  return base64Url(new Uint8Array(signature));
}

function base64Url(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
