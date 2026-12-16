import { afterEach, describe, expect, it, vi } from "vitest";

import { getAuthSiteUrl } from "@/lib/auth/site-url";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getAuthSiteUrl", () => {
  it("uses the current Vercel deployment host for preview callbacks", () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv(
      "VERCEL_URL",
      "grade-track-evolve-bkwtm74he-winson3.vercel.app",
    );
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://grade-track-evolve.vercel.app");

    expect(getAuthSiteUrl()?.origin).toBe(
      "https://grade-track-evolve-bkwtm74he-winson3.vercel.app",
    );
  });

  it("uses the Vercel production domain instead of a stale build-time URL", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv(
      "VERCEL_PROJECT_PRODUCTION_URL",
      "grade-track-evolve.vercel.app",
    );
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");

    expect(getAuthSiteUrl()?.origin).toBe("https://grade-track-evolve.vercel.app");
  });

  it("falls back to the configured site URL when no Vercel domain is available", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://grade-track-evolve.vercel.app");

    expect(getAuthSiteUrl()?.origin).toBe("https://grade-track-evolve.vercel.app");
  });

  it("uses NEXT_PUBLIC_SITE_URL for local development", () => {
    vi.stubEnv("VERCEL_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");

    expect(getAuthSiteUrl()?.origin).toBe("http://localhost:3000");
  });
});
