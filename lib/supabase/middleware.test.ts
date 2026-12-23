import { AuthSessionMissingError } from "@supabase/supabase-js";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getUser: vi.fn(),
  profile: vi.fn(),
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

import { updateSession } from "@/lib/supabase/middleware";

const dashboardRequest = (query = "") =>
  new NextRequest(`https://grade-track-evolve.vercel.app/dashboard${query}`);

function redirectUrl(response: Response) {
  const location = response.headers.get("location");
  if (!location) throw new Error("Expected middleware to return a redirect.");
  return new URL(location);
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
  mocks.getUser.mockResolvedValue({
    data: { user: null },
    error: null,
  });
  mocks.profile.mockResolvedValue({
    data: { role: "eleve" },
    error: null,
  });
});

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("updateSession site root", () => {
  it("forwards an auth code that lands on the site root to the callback", async () => {
    const response = await updateSession(
      new NextRequest("https://grade-track-evolve.vercel.app/?code=abc&flow=email"),
    );
    const location = redirectUrl(response);

    expect(location.pathname).toBe("/auth/callback");
    expect(location.searchParams.get("code")).toBe("abc");
    expect(location.searchParams.get("flow")).toBe("email");
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it("sends an anonymous visitor of the root to /login without an error", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthSessionMissingError(),
    });

    const response = await updateSession(
      new NextRequest("https://grade-track-evolve.vercel.app/"),
    );
    const location = redirectUrl(response);

    expect(location.pathname).toBe("/login");
    expect(location.search).toBe("");
  });

  it("treats a missing session on a protected page as a plain sign-in request", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: null },
      error: new AuthSessionMissingError(),
    });

    const location = redirectUrl(await updateSession(dashboardRequest()));

    expect(location.searchParams.get("auth_error")).toBe("required");
  });
});

describe("updateSession auth failures", () => {
  it("preserves an explicit error when a successful login loses its session", async () => {
    const response = await updateSession(
      dashboardRequest("?auth_attempt=email"),
    );
    const location = redirectUrl(response);

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("auth_error")).toBe("session");
  });

  it("explains ordinary protected-route redirects without calling them login failures", async () => {
    const response = await updateSession(dashboardRequest());
    const location = redirectUrl(response);

    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("auth_error")).toBe("required");
  });

  it("redirects missing Supabase build-time configuration with a visible error code", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    const response = await updateSession(dashboardRequest());

    expect(redirectUrl(response).searchParams.get("auth_error")).toBe(
      "configuration",
    );
  });

  it("reports a profile read failure instead of throwing a silent redirect", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "student-id", app_metadata: {} } },
      error: null,
    });
    mocks.profile.mockResolvedValue({
      data: null,
      error: { message: "profile query failed" },
    });

    const response = await updateSession(dashboardRequest());

    expect(redirectUrl(response).searchParams.get("auth_error")).toBe("profile");
  });

  it("removes the login marker when middleware confirms the session", async () => {
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "student-id", app_metadata: { role: "eleve" } } },
      error: null,
    });

    const response = await updateSession(
      dashboardRequest("?auth_attempt=email"),
    );

    expect(redirectUrl(response).pathname).toBe("/dashboard");
    expect(redirectUrl(response).searchParams.has("auth_attempt")).toBe(false);
  });
});

describe("updateSession class QR code", () => {
  const eleve = (metadata = {}) =>
    mocks.getUser.mockResolvedValue({
      data: { user: { id: "user-1", app_metadata: {}, user_metadata: metadata } },
      error: null,
    });
  const avecCookie = (chemin: string, classe = "ABCD2345") =>
    new NextRequest(`https://grade-track-evolve.vercel.app${chemin}`, {
      headers: { cookie: `gt_classe=${classe}` },
    });

  it("keeps the scanned class while an anonymous student signs in", async () => {
    const response = await updateSession(
      new NextRequest("https://grade-track-evolve.vercel.app/ecole?classe=abcd-2345"),
    );
    const location = redirectUrl(response);
    expect(location.pathname).toBe("/login");
    expect(location.search).toBe("?invitation=classe");
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("gt_classe=ABCD2345");
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Secure/i);
  });

  it("ignores a malformed class in the link", async () => {
    const response = await updateSession(
      new NextRequest("https://grade-track-evolve.vercel.app/ecole?classe=//evil.example"),
    );
    expect(redirectUrl(response).searchParams.get("auth_error")).toBe("required");
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  it("brings the student back to the class once, after sign-in", async () => {
    eleve();
    const response = await updateSession(avecCookie("/dashboard?auth_attempt=google"));
    expect(redirectUrl(response).href).toBe(
      "https://grade-track-evolve.vercel.app/ecole?classe=ABCD2345",
    );
    expect(response.headers.get("set-cookie")).toMatch(/gt_classe=;/);
    expect((await updateSession(avecCookie("/ecole?classe=ABCD2345"))).headers.get("location")).toBeNull();
  });

  it("never diverts staff or a pending school admin", async () => {
    eleve({ type_compte: "admin_etablissement" });
    expect(redirectUrl(await updateSession(avecCookie("/login"))).pathname).toBe("/administration/onboarding");
    eleve();
    mocks.profile.mockResolvedValue({ data: { role: "professeur" }, error: null });
    expect(redirectUrl(await updateSession(avecCookie("/login"))).pathname).toBe("/classe");
  });

  it("does not follow a forged cookie", async () => {
    eleve();
    const response = await updateSession(avecCookie("/dashboard", "evil.example"));
    expect(response.headers.get("location")).toBeNull();
  });
});
