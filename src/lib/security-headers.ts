/**
 * Security headers for every response.
 *
 * Enforced now (cannot break a screen): no MIME sniffing, strict referrer, locked-down browser features,
 * HTTPS-only (HSTS), and a CSP that blocks plugins, base-tag injection, form hijacking and framing by other sites.
 * Report-only: the full resource policy (scripts, styles, images, connections). Open the browser console on each screen;
 * when no "[Report Only]" violation appears, copy CSP_REPORT_ONLY into CSP_ENFORCED to enforce it.
 */
const BACKEND = "https://*.lovable.cloud https://*.supabase.co";
const BACKEND_WS = "wss://*.lovable.cloud wss://*.supabase.co";
// The Lovable editor previews the app inside a frame; no other site may frame it.
const FRAME_PARENTS =
  "'self' https://*.lovable.dev https://*.lovable.app https://*.lovableproject.com";

export const CSP_ENFORCED = [
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors ${FRAME_PARENTS}`,
].join("; ");

export const CSP_REPORT_ONLY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  `img-src 'self' data: blob: ${BACKEND}`,
  "media-src 'self' blob:",
  `connect-src 'self' ${BACKEND} ${BACKEND_WS}`,
  `frame-src ${BACKEND} blob:`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  `frame-ancestors ${FRAME_PARENTS}`,
].join("; ");

const BASE_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Content-Security-Policy": CSP_ENFORCED,
  "Content-Security-Policy-Report-Only": CSP_REPORT_ONLY,
};

/** Returns the same response with the security headers added. Never touches the body. */
export function withSecurityHeaders(response: Response, request: Request): Response {
  const extra = { ...BASE_HEADERS };
  if (new URL(request.url).protocol === "https:") {
    extra["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains";
  }
  const apply = (headers: Headers) => {
    for (const [name, value] of Object.entries(extra))
      if (!headers.has(name)) headers.set(name, value);
  };
  try {
    apply(response.headers);
    return response;
  } catch {
    // Some responses (redirects, proxied fetches) have immutable headers: rebuild without reading the body.
    const headers = new Headers(response.headers);
    apply(headers);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}
