import { describe, expect, it } from "vitest";
import { CSP_ENFORCED, CSP_REPORT_ONLY, withSecurityHeaders } from "@/lib/security-headers";

const https = new Request("https://app.example/dashboard");
const http = new Request("http://localhost:3000/dashboard");

describe("withSecurityHeaders", () => {
  it("adds the protective headers to a normal response", () => {
    const res = withSecurityHeaders(new Response("ok"), https);
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=");
    expect(res.headers.get("content-security-policy")).toBe(CSP_ENFORCED);
    expect(res.headers.get("content-security-policy-report-only")).toBe(CSP_REPORT_ONLY);
  });
  it("does not send HSTS over plain http (local development)", () => {
    expect(
      withSecurityHeaders(new Response("ok"), http).headers.get("strict-transport-security"),
    ).toBeNull();
  });
  it("keeps the body and status untouched", async () => {
    const res = withSecurityHeaders(new Response("hello", { status: 201 }), https);
    expect(res.status).toBe(201);
    expect(await res.text()).toBe("hello");
  });
  it("works on responses whose headers are immutable (redirects)", () => {
    const res = withSecurityHeaders(Response.redirect("https://app.example/login", 302), https);
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://app.example/login");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });
  it("never overrides a header a route already set", () => {
    const res = withSecurityHeaders(
      new Response("x", { headers: { "referrer-policy": "no-referrer" } }),
      https,
    );
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  });
  it("blocks framing by other sites and plugins", () => {
    expect(CSP_ENFORCED).toContain("object-src 'none'");
    expect(CSP_ENFORCED).toMatch(/frame-ancestors 'self' https:\/\/\*\.lovable\.dev/);
    expect(CSP_ENFORCED).not.toContain("frame-ancestors *");
  });
  it("lets the app reach only its own backend and fonts", () => {
    expect(CSP_REPORT_ONLY).toContain("connect-src 'self' https://*.lovable.cloud");
    expect(CSP_REPORT_ONLY).toContain("https://fonts.gstatic.com");
    expect(CSP_REPORT_ONLY).not.toMatch(/script-src[^;]*https:\/\/(?!\*)/);
  });
});
