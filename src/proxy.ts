import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import { CHANNEL_COOKIE, CHANNEL_MAX_AGE, decodeTouch, detectTouch, encodeTouch, nextTouch, shortLinkTouch, type Touch } from "./lib/attribution";
import { legacyListing } from "./lib/legacy-redirects";
import { SESSION_COOKIE } from "./lib/session";
import { missingPagePath, movedProductPath } from "./lib/seo-content/slug";

const intl = createMiddleware(routing);

// Search engines need a real 404 and a real permanent redirect, and a streamed page can send neither:
// its 200 is already out when it learns the product or category is missing. So the answer is decided here.
export default async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname === "/admin" || request.nextUrl.pathname.startsWith("/admin/")) return adminGate(request);
  const short = shortLinkTouch(request.nextUrl.pathname);
  if (short) return shortLink(request, short);
  // Old shop listings: one permanent redirect, without the old filters (see legacyListing).
  const listing = legacyListing(request.nextUrl.pathname);
  if (listing) return remember(request, NextResponse.redirect(new URL(listing, request.nextUrl.origin), 308));
  return remember(request, await route(request));
}

/** electrobrothers.com/ig: remember Instagram, then open the home page with a clean address. */
function shortLink(request: NextRequest, touch: Touch) {
  const response = NextResponse.redirect(new URL("/", request.nextUrl.origin), 307);
  if (request.method === "GET") setTouch(response, touch);
  return response;
}

function setTouch(response: NextResponse, touch: Touch) {
  response.cookies.set(CHANNEL_COOKIE, encodeTouch(touch), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: CHANNEL_MAX_AGE,
    path: "/",
  });
}

/**
 * A signed-out visit to an admin page gets a real 302 to the login. The page itself can only redirect after its
 * 200 has started streaming, so the answer is decided here. Only "is there a session cookie" is checked: whether it
 * is valid is still decided by the page and every action, so this never lets anyone in.
 */
function adminGate(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const open = pathname === "/admin/login" || pathname.startsWith("/admin/login/");
  // Only page loads: a server action (POST) answers for itself.
  const read = request.method === "GET" || request.method === "HEAD";
  if (open || !read || request.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();
  return NextResponse.redirect(new URL("/admin/login", request.nextUrl.origin), 302);
}

/**
 * Keeps where the visitor came from (Instagram, Google...) for the order to pick up at checkout. Only real
 * page loads count: in-app navigation and prefetches carry the shop itself as their origin.
 */
function remember(request: NextRequest, response: NextResponse) {
  // Next hides its own flight headers from the proxy, so a client navigation is told apart by what the
  // browser says it is fetching: anything but a document.
  const dest = request.headers.get("sec-fetch-dest");
  if (request.method !== "GET" || (dest && dest !== "document")) return response;
  const visit = detectTouch(request.nextUrl, request.headers.get("referer"), request.headers.get("host")?.split(":")[0] ?? request.nextUrl.hostname);
  const next = nextTouch(decodeTouch(request.cookies.get(CHANNEL_COOKIE)?.value), visit);
  if (next) setTouch(response, next);
  return response;
}

// Products and categories found a moment ago: the check below is a request to our own API (a second function
// call, and a database read), so a page that was just found to exist is not asked about again for a minute.
// Only "exists" is remembered: a missing or moved page is always checked fresh.
const FOUND_FOR_MS = 60_000;
const found = new Map<string, number>();

async function route(request: NextRequest) {
  const match = request.nextUrl.pathname.match(/^(\/en)?\/(products|category)\/([^/]+)$/);
  if (match) {
    const prefix = match[1] ?? "";
    const lookup = match[2] === "products" ? "product-redirect" : "category-exists";
    try {
      const slug = decodeURIComponent(match[3]);
      const key = `${lookup}:${slug}`;
      if ((found.get(key) ?? 0) > Date.now()) return intl(request);
      const res = await fetch(new URL(`/api/${lookup}?slug=${encodeURIComponent(slug)}`, request.nextUrl.origin), { signal: AbortSignal.timeout(5000) });
      const { exists, to } = (await res.json()) as { exists: boolean; to?: string | null };
      if (to) return NextResponse.redirect(new URL(movedProductPath(prefix, to), request.nextUrl.origin), 308);
      if (exists === false) return NextResponse.rewrite(new URL(missingPagePath(prefix), request.nextUrl.origin));
      if (exists) {
        if (found.size > 500) found.clear();
        found.set(key, Date.now() + FOUND_FOR_MS);
      }
    } catch {
      // The page itself still shows the 404 or redirects in the browser.
    }
  }
  return intl(request);
}

export const config = {
  // Skip API routes, Next internals and any file with an extension. The admin is let in only to be gated above.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
