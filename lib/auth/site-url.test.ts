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

  it("uses the configured site URL outside Vercel previews", () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://grade-track-evolve.vercel.app");

    expect(getAuthSiteUrl()?.origin).toBe("https://grade-track-evolve.vercel.app");
  });
});
