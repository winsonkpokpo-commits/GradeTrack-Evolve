import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createClient: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: mocks.createClient,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: mocks.redirect,
}));

import { login, signup } from "@/lib/actions/auth";
import { SupabaseConfigurationError } from "@/lib/supabase/config";

afterEach(() => {
  vi.clearAllMocks();
});

describe("auth server actions", () => {
  it("returns a visible login error when Supabase configuration is missing", async () => {
    mocks.createClient.mockRejectedValue(
      new SupabaseConfigurationError([
        "NEXT_PUBLIC_SUPABASE_URL",
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ]),
    );

    await expect(login({ error: null }, new FormData())).resolves.toMatchObject({
      error: "Le service d’authentification est mal configuré. Contactez le support.",
    });
  });

  it("returns a visible signup error when Supabase configuration is missing", async () => {
    mocks.createClient.mockRejectedValue(
      new SupabaseConfigurationError(["NEXT_PUBLIC_SUPABASE_URL"]),
    );

    await expect(signup({ error: null }, new FormData())).resolves.toMatchObject({
      error: "Le service d’authentification est mal configuré. Contactez le support.",
    });
  });

  it("reports email confirmation instead of redirecting without a session", async () => {
    mocks.createClient.mockResolvedValue({
      auth: {
        signUp: vi.fn().mockResolvedValue({
          data: { session: null, user: { id: "student-id" } },
          error: null,
        }),
      },
    });

    const formData = new FormData();
    formData.set("email", "student@example.test");
    formData.set("password", "correct-horse");
    formData.set("nom", "Doe");
    formData.set("prenom", "Jane");
    formData.set("type_compte", "eleve");
    formData.set("accord", "on");

    await expect(signup({ error: null }, formData)).resolves.toMatchObject({
      error: null,
      success: expect.stringContaining("e-mail de confirmation"),
    });
    expect(mocks.redirect).not.toHaveBeenCalled();
  });

  it("sends the confirmation link to the auth callback of the current deployment", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "grade-track-evolve.vercel.app");
    const signUp = vi.fn().mockResolvedValue({
      data: { session: null, user: { id: "student-id" } },
      error: null,
    });
    mocks.createClient.mockResolvedValue({ auth: { signUp } });

    const formData = new FormData();
    formData.set("email", "student@example.test");
    formData.set("password", "correct-horse");
    formData.set("nom", "Doe");
    formData.set("prenom", "Jane");
    formData.set("type_compte", "eleve");
    formData.set("accord", "on");

    await signup({ error: null }, formData);

    expect(signUp.mock.calls[0][0].options.emailRedirectTo).toBe(
      "https://grade-track-evolve.vercel.app/auth/callback?flow=email",
    );
    vi.unstubAllEnvs();
  });

  it("refuse un compte élève sans âge confirmé ni accord d'un parent", async () => {
    const formData = new FormData();
    for (const champ of ["email", "password", "nom", "prenom"]) formData.set(champ, "x");
    formData.set("type_compte", "eleve");

    await expect(signup({ error: null }, formData)).resolves.toEqual({
      error: "Confirmez votre âge ou l’accord d’un parent.",
    });
  });
});
