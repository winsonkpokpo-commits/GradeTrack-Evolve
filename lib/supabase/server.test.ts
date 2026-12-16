import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createServerClient: vi.fn(),
  setCookie: vi.fn(),
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (...args: unknown[]) => mocks.createServerClient(...args),
}));
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    getAll: () => [],
    set: mocks.setCookie,
  })),
}));

import { createClient } from "@/lib/supabase/server";

afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

describe("server Supabase cookie persistence", () => {
  it("ignores only the known read-only Server Component cookie error", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
    mocks.createServerClient.mockImplementation((_url, _key, options) => ({
      options,
    }));
    mocks.setCookie.mockImplementation(() => {
      throw new Error(
        "Cookies can only be modified in a Server Action or Route Handler.",
      );
    });

    const client = await createClient();
    const options = mocks.createServerClient.mock.calls[0][2];

    expect(() =>
      options.cookies.setAll([{ name: "session", value: "token", options: {} }]),
    ).not.toThrow();
    expect(client).toBeDefined();
  });

  it("surfaces unrelated cookie write failures instead of losing the session silently", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
    mocks.createServerClient.mockImplementation((_url, _key, options) => ({
      options,
    }));
    mocks.setCookie.mockImplementation(() => {
      throw new Error("Cookie store failed");
    });

    await createClient();
    const options = mocks.createServerClient.mock.calls[0][2];

    expect(() =>
      options.cookies.setAll([{ name: "session", value: "token", options: {} }]),
    ).toThrow("Cookie store failed");
  });
});
