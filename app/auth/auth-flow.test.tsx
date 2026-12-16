import { cleanup, render, screen } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  exchangeCodeForSession: vi.fn(),
  getUser: vi.fn(),
  profile: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      signInWithPassword: mocks.signInWithPassword,
      exchangeCodeForSession: mocks.exchangeCodeForSession,
    },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(() => ({ overrideTypes: mocks.profile })),
        })),
      })),
    })),
  })),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({
    auth: { getUser: mocks.getUser },
    from: vi.fn(() => ({
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: vi.fn(() => ({ overrideTypes: mocks.profile })),
        })),
      })),
    })),
  })),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    mocks.redirect(path);
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));

import { GET as googleCallback } from "@/app/auth/callback/route";
import { LoginForm } from "@/components/auth/login-form";
import { login } from "@/lib/actions/auth";
import { updateSession } from "@/lib/supabase/middleware";

beforeEach(() => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "grade-track-evolve.vercel.app");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

  mocks.profile.mockResolvedValue({ data: { role: "eleve" }, error: null });
  mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

async function expectVisibleSessionFailure(authAttempt: "email" | "google") {
  const response = await updateSession(
    new NextRequest(
      `https://grade-track-evolve.vercel.app/dashboard?auth_attempt=${authAttempt}`,
    ),
  );
  const location = response.headers.get("location");
  expect(location).not.toBeNull();
  const loginUrl = new URL(location!);
  expect(loginUrl.searchParams.get("auth_error")).toBe("session");

  window.history.replaceState({}, "", loginUrl.pathname + loginUrl.search);
  render(<LoginForm />);
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "la session n’a pas pu être rétablie",
  );
}

describe("authentication handoff to protected pages", () => {
  it("shows why an email login returns to /login when middleware cannot restore its session", async () => {
    mocks.signInWithPassword.mockResolvedValue({
      data: {
        user: { id: "student-id", app_metadata: { role: "eleve" } },
        session: { access_token: "test-token" },
      },
      error: null,
    });

    const formData = new FormData();
    formData.set("email", "student@example.test");
    formData.set("password", "correct-horse");

    await expect(login({ error: null }, formData)).rejects.toThrow(
      "NEXT_REDIRECT:/dashboard?auth_attempt=email",
    );
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/dashboard?auth_attempt=email",
    );

    await expectVisibleSessionFailure("email");
  });

  it("shows why Google OAuth returns to /login when middleware cannot restore its session", async () => {
    mocks.exchangeCodeForSession.mockResolvedValue({
      data: {
        user: { user_metadata: {} },
      },
      error: null,
    });

    const callback = await googleCallback(
      new NextRequest(
        "https://grade-track-evolve.vercel.app/auth/callback?code=oauth-code",
      ),
    );
    expect(callback.headers.get("location")).toBe(
      "https://grade-track-evolve.vercel.app/dashboard?auth_attempt=google",
    );

    await expectVisibleSessionFailure("google");
  });
});
