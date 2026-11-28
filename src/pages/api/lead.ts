import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import {
  TURNSTILE_TEST_SECRET_KEY,
  isLocalHostname,
  validateLeadSubmission
} from "../../lib/leadProtection";
import { isAllowedRequestOrigin } from "../../lib/requestOrigin";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const phonePattern = /^\+?[0-9 ()-]{7,20}$/;
const maxUploadBytes = 4 * 1024 * 1024;
const uploadFieldName = "pitch_deck_file";
const allowedUploadExtensions = new Set(["pdf", "ppt", "pptx", "key", "doc", "docx", "png", "jpg", "jpeg"]);
const reservedFieldNames = new Set([
  uploadFieldName,
  "cf-turnstile-response",
  "company_fax",
  "form_started_at",
  "name",
  "email",
  "topic",
  "message",
  "source"
]);

export const POST: APIRoute = async ({ request }) => {
  const allowedOrigin = env.ALLOWED_ORIGIN || "https://piraiee.com";
  if (!isAllowedRequestOrigin(request, allowedOrigin)) {
    return json({ ok: false, error: "Invalid origin" }, 403);
  }

  const form = await request.formData();
  const validation = validateLeadSubmission(form, request.headers.get("referer") || "");
  if (!validation.ok) {
    console.warn("Blocked form submission", { reason: validation.reason });
    if (validation.stealth) return json({ ok: true });
    return json({ ok: false, error: "Unable to verify this submission. Please review the form and try again." }, 400);
  }

  const requestHostname = new URL(request.url).hostname;
  const isLocalRequest = isLocalHostname(requestHostname);
  const turnstileSecret = isLocalRequest ? TURNSTILE_TEST_SECRET_KEY : env.TURNSTILE_SECRET_KEY;
  if (!turnstileSecret) {
    console.error("Form protection is missing TURNSTILE_SECRET_KEY");
    return json({ ok: false, error: "Form verification is temporarily unavailable. Please try again shortly." }, 503);
  }

  const turnstileToken = clean(form.get("cf-turnstile-response"));
  const turnstileValid = await verifyTurnstile(
    turnstileSecret,
    turnstileToken,
    request,
    validation.value.config.action,
    isLocalRequest
  );
  if (!turnstileValid) {
    return json({ ok: false, error: "Verification failed. Please refresh the page and try again." }, 400);
  }

  const uploadedFile = await readUpload(form);
  if (uploadedFile instanceof Response) return uploadedFile;

  const fields = Object.fromEntries(
    Array.from(form.entries())
      .filter(([key]) => !reservedFieldNames.has(key))
      .map(([key, value]) => [key, clean(value)])
  );

  const payload = {
    formName: validation.value.config.formName,
    name: validation.value.name,
    email: validation.value.email,
    topic: validation.value.topic,
    message: validation.value.message,
    source: validation.value.source,
    fields,
    uploadedFile,
    page: request.headers.get("referer") || "",
    submittedAt: new Date().toISOString(),
    webhookSecret: env.GOOGLE_SCRIPT_SECRET || ""
  };

  if (!emailPattern.test(payload.email)) {
    return json({ ok: false, error: "Please complete all required fields." }, 400);
  }

  if (fields.phone && !phonePattern.test(fields.phone)) {
    return json({ ok: false, error: "Please enter a valid phone number." }, 400);
  }

  if (!env.GOOGLE_SCRIPT_URL || !env.GOOGLE_SCRIPT_SECRET) {
    console.error("Form delivery is missing GOOGLE_SCRIPT_URL or GOOGLE_SCRIPT_SECRET");
    return json({ ok: false, error: "Form delivery is temporarily unavailable. Please try again shortly." }, 503);
  }

  try {
    const response = await fetch(env.GOOGLE_SCRIPT_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "follow"
    });
    const result = await parseWebhookResponse(response);

    if (!response.ok || !result.ok || !result.rowSaved || !result.emailSent) {
      console.error("Form delivery was not confirmed", { status: response.status, result });
      return json({ ok: false, error: "Your message could not be confirmed. Please try again." }, 502);
    }

    return json({ ok: true, id: result.id });
  } catch (error) {
    console.error("Form delivery failed", error);
    return json({ ok: false, error: "Submission service unavailable. Please try again." }, 502);
  }
};

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.trim().slice(0, 5000) : "";
}

async function readUpload(form: FormData) {
  const files = form.getAll(uploadFieldName).filter((value): value is File => value instanceof File && value.size > 0);
  if (files.length === 0) return null;
  if (files.length > 1) return json({ ok: false, error: "Please upload only one file." }, 400);

  const file = files[0];
  if (file.size > maxUploadBytes) {
    return json({ ok: false, error: "Please upload a file smaller than 4MB." }, 400);
  }
  if (!allowedUploadExtensions.has(fileExtension(file.name))) {
    return json({ ok: false, error: "Please upload a PDF, presentation, document, or image file." }, 400);
  }

  return {
    name: safeFileName(file.name),
    originalName: file.name,
    size: file.size,
    type: file.type || "application/octet-stream",
    base64: arrayBufferToBase64(await file.arrayBuffer())
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunkSize));
  }
  return btoa(binary);
}

function safeFileName(name: string) {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);
  return cleaned || "attachment";
}

function fileExtension(name: string) {
  return name.split(".").pop()?.toLowerCase() || "";
}

async function parseWebhookResponse(response: Response) {
  const text = await response.text();
  try {
    return JSON.parse(text) as { ok?: boolean; rowSaved?: boolean; emailSent?: boolean; id?: number; error?: string };
  } catch {
    return { ok: false, error: "Invalid delivery response" };
  }
}

async function verifyTurnstile(
  secret: string,
  token: string,
  request: Request,
  expectedAction: string,
  isLocalRequest: boolean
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
    };
    if (!result.success) return false;
    if (isLocalRequest) return true;
    return result.action === expectedAction
      && (result.hostname === "piraiee.com" || result.hostname === "www.piraiee.com");
  } catch (error) {
    console.error("Turnstile validation failed", error);
    return false;
  }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
