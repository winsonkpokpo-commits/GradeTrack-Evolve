import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  updateUser: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({ auth })),
}));

import { GET } from "@/app/auth/callback/route";

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("Google auth callback", () => {
  it("records administrator onboarding intent and redirects to onboarding", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "grade-track-evolve-preview-team.vercel.app");
    auth.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: { user_metadata: {} },
      },
      error: null,
    });
    auth.updateUser.mockResolvedValue({ error: null });

    const response = await GET(
      new NextRequest(
        "https://grade-track-evolve-preview-team.vercel.app/auth/callback?code=oauth-code&type_compte=admin_etablissement",
      ),
    );

    expect(auth.updateUser).toHaveBeenCalledWith({
      data: { type_compte: "admin_etablissement" },
    });
    expect(response.headers.get("location")).toBe(
      "https://grade-track-evolve-preview-team.vercel.app/administration/onboarding?auth_attempt=google",
    );
  });

  it("restores administrator onboarding for an existing Google account", async () => {
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("VERCEL_URL", "grade-track-evolve-preview-team.vercel.app");
    auth.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: {
          user_metadata: { type_compte: "admin_etablissement" },
        },
      },
      error: null,
    });

    const response = await GET(
      new NextRequest(
        "https://grade-track-evolve-preview-team.vercel.app/auth/callback?code=oauth-code",
      ),
    );

    expect(auth.updateUser).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toBe(
      "https://grade-track-evolve-preview-team.vercel.app/administration/onboarding?auth_attempt=google",
    );
  });
});
