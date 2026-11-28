const productionOrigins = new Set([
  "https://piraiee.com",
  "https://www.piraiee.com"
]);

export function isAllowedRequestOrigin(request: Request, configuredOrigin = "") {
  const allowedOrigins = new Set(productionOrigins);
  const requestUrl = new URL(request.url);
  const isLocalRequest = isLocalHostname(requestUrl.hostname);
  allowedOrigins.add(requestUrl.origin);

  const normalizedConfiguredOrigin = normalizeOrigin(configuredOrigin);
  if (normalizedConfiguredOrigin) allowedOrigins.add(normalizedConfiguredOrigin);

  const origin = normalizeOrigin(request.headers.get("origin") || "");
  if (origin) return allowedOrigins.has(origin) || (isLocalRequest && isLocalOrigin(origin));

  const referer = normalizeOrigin(request.headers.get("referer") || "");
  return Boolean(
    referer
    && (allowedOrigins.has(referer) || (isLocalRequest && isLocalOrigin(referer)))
  );
}

function normalizeOrigin(value: string) {
  if (!value || value === "null") return "";
  try {
    return new URL(value).origin;
  } catch {
    return "";
  }
}

function isLocalOrigin(origin: string) {
  try {
    return isLocalHostname(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function isLocalHostname(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}
