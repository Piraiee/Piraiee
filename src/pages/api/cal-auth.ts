import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  TURNSTILE_TEST_SECRET_KEY,
  isLocalHostname
} from "../../lib/leadProtection";
import { isAllowedRequestOrigin } from "../../lib/requestOrigin";
import {
  calCookieOptions,
  createCalSession,
  getCalCookieName
} from "../../lib/calAuth";

export const GET: APIRoute = ({ redirect }) => redirect("/cal/", 303);

export const POST: APIRoute = async ({ request, cookies, redirect }) => {
  const requestUrl = new URL(request.url);
  if (!isAllowedRequestOrigin(request, env.ALLOWED_ORIGIN || "https://piraiee.com")) {
    return new Response("Invalid origin", { status: 403 });
  }

  const authSecret = env.CAL_AUTH_SECRET;
  const isLocalRequest = isLocalHostname(requestUrl.hostname);
  const turnstileSecret = env.TURNSTILE_SECRET_KEY
    || (isLocalRequest ? TURNSTILE_TEST_SECRET_KEY : "");
  const isTurnstileTest = turnstileSecret === TURNSTILE_TEST_SECRET_KEY;
  if (!authSecret || !turnstileSecret) {
    return redirect("/cal/?error=setup", 303);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return redirect("/cal/?error=verification", 303);
  }
  const turnstileToken = String(form.get("cf-turnstile-response") ?? "").trim();
  const turnstileValid = await verifyTurnstile(
    turnstileSecret,
    turnstileToken,
    request,
    "calendar",
    isTurnstileTest
  );
  if (!turnstileValid) {
    return redirect("/cal/?error=verification", 303);
  }

  cookies.set(
    getCalCookieName(),
    await createCalSession(authSecret),
    calCookieOptions(requestUrl.hostname)
  );
  return redirect("/cal/", 303);
};

async function verifyTurnstile(
  secret: string,
  token: string,
  request: Request,
  expectedAction: string,
  isTurnstileTest: boolean
) {
  if (!token || token.length > 2048) return false;
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  const remoteIp = request.headers.get("CF-Connecting-IP");
  if (remoteIp) body.set("remoteip", remoteIp);

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return false;
    const result = (await response.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      metadata?: { result_with_testing_key?: boolean };
    };
    if (!result.success) return false;
    if (isTurnstileTest) return result.metadata?.result_with_testing_key === true;
    return result.action === expectedAction
      && (result.hostname === "piraiee.com" || result.hostname === "www.piraiee.com");
  } catch (error) {
    console.error("Calendar Turnstile validation failed", error);
    return false;
  }
}
