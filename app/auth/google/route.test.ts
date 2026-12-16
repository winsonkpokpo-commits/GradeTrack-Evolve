import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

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
