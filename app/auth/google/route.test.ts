import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SupabaseConfigurationError } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

const auth = vi.hoisted(() => ({
  signInWithOAuth: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth })),
}));

import { GET } from "@/app/auth/google/route";

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("Google signup route", () => {
  it("uses the Vercel production domain for OAuth redirects", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "grade-track-evolve.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    auth.signInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/oauth" },
      error: null,
    });

    await GET(
      new NextRequest("https://grade-track-evolve.vercel.app/auth/google"),
    );

    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo: "https://grade-track-evolve.vercel.app/auth/callback",
      },
    });
  });

  it("returns to login with a visible message when public Supabase config is missing", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "grade-track-evolve.vercel.app");
    vi.mocked(createClient).mockRejectedValueOnce(
      new SupabaseConfigurationError([
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ]),
    );

    const response = await GET(
      new NextRequest("https://grade-track-evolve.vercel.app/auth/google"),
    );

    expect(response.headers.get("location")).toBe(
      "https://grade-track-evolve.vercel.app/login?auth_error=configuration",
    );
  });

  it("preserves administrator intent through the OAuth callback URL", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "grade-track-evolve-preview-team.vercel.app");
    auth.signInWithOAuth.mockResolvedValue({
      data: { url: "https://accounts.google.com/oauth" },
      error: null,
    });

    const response = await GET(
      new NextRequest(
        "https://grade-track-evolve-preview-team.vercel.app/auth/google?type_compte=admin_etablissement",
      ),
    );

    expect(auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: "google",
      options: {
        redirectTo:
          "https://grade-track-evolve-preview-team.vercel.app/auth/callback?type_compte=admin_etablissement",
      },
    });
    expect(response.headers.get("location")).toBe(
      "https://accounts.google.com/oauth",
    );
  });
});
