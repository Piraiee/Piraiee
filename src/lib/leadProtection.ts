export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";
export const feedbackMeetingSourceMaxLength = 120;

export const leadFormConfigs = {
  "piraiee.com/contact": {
    formName: "General Contact",
    action: "contact",
    refererPaths: ["/", "/deals/"]
  },
  "piraiee.com/clarity-session": {
    formName: "Clarity Session Request",
    action: "clarity",
    refererPaths: ["/", "/startups/"]
  },
  "piraiee.com/startup-pitch": {
    formName: "Pitch or Level Up",
    action: "pitch",
    refererPaths: ["/startups/"]
  },
  "piraiee.com/feedback": {
    formName: "Mentoring Feedback",
    action: "feedback",
    refererPaths: ["/feedback/"]
  }
} as const;

export type LeadSource = keyof typeof leadFormConfigs;
export type LeadFormConfig = (typeof leadFormConfigs)[LeadSource];

type ValidatedLead = {
  config: LeadFormConfig;
  email: string;
  message: string;
  name: string;
  source: LeadSource;
  topic: string;
};

type ValidationResult =
  | { ok: true; value: ValidatedLead }
  | { ok: false; reason: string; stealth?: boolean };

const contactTopics = new Set([
  "Strategic Advisory (long-term)",
  "Clarity Session (60-90 min)",
  "Startup Mentoring",
  "Startup Scouting",
  "Interim Leadership",
  "Partnership Opportunity",
  "Investor or Deal Introduction",
  "Speaking Engagement",
  "Startup Competition / Judge",
  "University Lecture",
  "Interview / Podcast / Media",
  "Coffee & Networking",
  "Something Else"
]);
const timelines = new Set(["This week", "This month", "Next 3 months", "Just exploring"]);
const clarityRoles = new Set([
  "Founder / startup",
  "Corporate innovation team",
  "Investor / fund",
  "Accelerator / ecosystem organization",
  "Other"
]);
const clarityStages = new Set(["Idea", "MVP", "Early users", "Revenue", "Scaling", "Corporate initiative"]);
const unclearAreas = new Set([
  "Market fit",
  "Business model",
  "Positioning",
  "Go-to-market",
  "Product direction",
  "AI / automation opportunity",
  "Team / execution",
  "Other"
]);
const budgetOptions = new Set(["Yes", "Not yet", "I am exploring"]);
const nextSteps = new Set([
  "30-minute clarity call",
  "Interim / advisory discussion",
  "Workshop / team session",
  "Not sure yet"
]);
const meetingSources = new Set(["Startup Grind", "Venture Cafe", "Google for Startups", "Pitch Me Baby", "Other"]);
const startupIndustries = new Set([
  "AI and automation",
  "B2B software",
  "Consumer",
  "Deep tech",
  "Fintech",
  "Health and biotech",
  "Climate and energy",
  "Space and defense",
  "Other"
]);
const startupStages = new Set(["Idea", "MVP", "Early users", "Revenue", "Scaling"]);
const ratings = new Set(["Strongly disagree", "Disagree", "Neutral", "Agree", "Strongly agree"]);
const testimonialPermissions = new Set(["Yes", "No"]);
const followUpOptions = new Set(["Yes, please follow up", "Not right now", "I will get in touch"]);
const blockedEmailDomains = new Set(["emalupe.com"]);
const urlInNamePattern = /(?:https?:\/\/|www\.|(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|info|biz|xyz|top|site|online|click|link)(?:\/|\b))/i;

export function validateLeadSubmission(form: FormData, referer: string, now = Date.now()): ValidationResult {
  if (value(form, "company_fax")) return { ok: false, reason: "honeypot", stealth: true };

  const startedAt = Number(value(form, "form_started_at"));
  const formAge = now - startedAt;
  if (!Number.isFinite(startedAt) || formAge < 1500 || formAge > 24 * 60 * 60 * 1000) {
    return { ok: false, reason: "invalid-form-age" };
  }

  const source = value(form, "source") as LeadSource;
  const config = leadFormConfigs[source];
  if (!config) return { ok: false, reason: "invalid-source" };
  if (!isAllowedReferer(referer, config.refererPaths)) return { ok: false, reason: "invalid-referer" };

  const name = source === "piraiee.com/startup-pitch" || source === "piraiee.com/feedback"
    ? `${value(form, "first_name")} ${value(form, "last_name")}`.trim()
    : value(form, "name");
  const email = value(form, "email");
  const emailDomain = email.split("@").pop()?.toLowerCase() || "";

  if (name.length < 2 || name.length > 120 || !/[a-z\p{L}]{2}/iu.test(name) || urlInNamePattern.test(name)) {
    return { ok: false, reason: "invalid-name" };
  }
  if (blockedEmailDomains.has(emailDomain)) return { ok: false, reason: "blocked-email-domain" };

  let topic = value(form, "topic");
  let message = value(form, "message");

  if (source === "piraiee.com/contact") {
    if (!contactTopics.has(topic) || !timelines.has(value(form, "timeline"))) {
      return { ok: false, reason: "invalid-contact-fields" };
    }
    if (!isMeaningfulMessage(message, 15)) return { ok: false, reason: "invalid-message" };
  }

  if (source === "piraiee.com/clarity-session") {
    topic = "Clarity Session Request";
    if (
      !clarityRoles.has(value(form, "role"))
      || !clarityStages.has(value(form, "stage"))
      || !unclearAreas.has(value(form, "unclear_area"))
      || !budgetOptions.has(value(form, "budget_authority"))
      || !nextSteps.has(value(form, "preferred_next_step"))
      || !isOptionalHttpUrl(value(form, "website_or_linkedin"))
      || !isMeaningfulMessage(message, 15)
    ) {
      return { ok: false, reason: "invalid-clarity-fields" };
    }
  }

  if (source === "piraiee.com/startup-pitch") {
    topic = "Startup Pitch or Level Up";
    if (
      !value(form, "first_name")
      || !value(form, "last_name")
      || !value(form, "company")
      || !meetingSources.has(value(form, "meeting_source"))
      || !startupIndustries.has(value(form, "industry"))
      || !startupStages.has(value(form, "stage"))
      || value(form, "privacy_consent") !== "I agree"
      || !isOptionalHttpUrl(value(form, "website"))
      || !isOptionalHttpUrl(value(form, "pitch_deck_url"))
      || !isMeaningfulMessage(message, 30)
    ) {
      return { ok: false, reason: "invalid-pitch-fields" };
    }
  }

  if (source === "piraiee.com/feedback") {
    topic = "Mentoring Session Feedback";
    const meetingSource = value(form, "meeting_source");
    const ratingKeys = ["priorities", "narrative", "market", "strategy", "confidence", "next_steps", "actionable", "respectful"];
    if (
      !value(form, "first_name")
      || !value(form, "last_name")
      || !meetingSource
      || meetingSource.length > feedbackMeetingSourceMaxLength
      || /[\r\n\u2028\u2029]/.test(meetingSource)
      || form.getAll("meeting_source").length !== 1
      || !clarityStages.has(value(form, "stage"))
      || ratingKeys.some((key) => !ratings.has(value(form, `rating_${key}`)))
      || !testimonialPermissions.has(value(form, "testimonial_permission"))
      || !followUpOptions.has(value(form, "follow_up"))
      || value(form, "privacy_consent") !== "I agree"
      || !isOptionalHttpUrl(value(form, "website"))
    ) {
      return { ok: false, reason: "invalid-feedback-fields" };
    }
    message = value(form, "testimonial") || "Mentoring session feedback submitted.";
  }

  return { ok: true, value: { config, email, message, name, source, topic } };
}

export function isLocalHostname(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";
}

function value(form: FormData, key: string) {
  const entry = form.get(key);
  return typeof entry === "string" ? entry.trim().slice(0, 5000) : "";
}

function isMeaningfulMessage(input: string, minimumLength: number) {
  const normalized = input.replace(/\s+/g, " ").trim();
  return normalized.length >= minimumLength
    && normalized.split(" ").length >= 2
    && (normalized.match(/[a-z\p{L}]/giu)?.length || 0) >= 6;
}

function isOptionalHttpUrl(input: string) {
  if (!input) return true;
  try {
    const url = new URL(input);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isAllowedReferer(referer: string, allowedPaths: readonly string[]) {
  try {
    const url = new URL(referer);
    const allowedHost = url.hostname === "piraiee.com"
      || url.hostname === "www.piraiee.com"
      || isLocalHostname(url.hostname);
    if (!allowedHost) return false;
    return allowedPaths.some((path) => path === "/" ? url.pathname === "/" : url.pathname.startsWith(path));
  } catch {
    return false;
  }
}
