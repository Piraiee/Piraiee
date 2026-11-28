import { defineMiddleware } from "astro:middleware";

const permanentPathRedirects = new Map([
  ["/home", "/"],
  ["/home/", "/"],
  ["/book", "/books/"],
  ["/book/", "/books/"],
  [
    "/blog/foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-fl",
    "/blog/foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-flux/"
  ],
  [
    "/blog/foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-fl/",
    "/blog/foreign-startups-seek-growth-in-the-polish-market-overcoming-bureaucracy-and-regulatory-flux/"
  ]
]);

const canonicalSlashPaths = new Set([
  "/about",
  "/startups",
  "/books",
  "/deals",
  "/blog",
  "/privacy",
  "/feedback",
  "/share-preview",
  "/cal"
]);

export const onRequest = defineMiddleware(async (context, next) => {
  const canonicalUrl = new URL(context.url);
  let shouldRedirect = false;

  if (
    canonicalUrl.hostname === "www.piraiee.com"
    && (context.request.method === "GET" || context.request.method === "HEAD")
  ) {
    canonicalUrl.hostname = "piraiee.com";
    shouldRedirect = true;
  }

  const permanentPath = permanentPathRedirects.get(canonicalUrl.pathname);
  if (permanentPath) {
    canonicalUrl.pathname = permanentPath;
    shouldRedirect = true;
  } else if (
    (context.request.method === "GET" || context.request.method === "HEAD") &&
    canonicalSlashPaths.has(canonicalUrl.pathname)
  ) {
    canonicalUrl.pathname += "/";
    shouldRedirect = true;
  }

  if (shouldRedirect) {
    return context.redirect(canonicalUrl.toString(), 301);
  }

  return next();
});
