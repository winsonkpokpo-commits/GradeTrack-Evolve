import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getSupabasePublicConfig,
  SupabaseConfigurationError,
} from "@/lib/supabase/config";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSupabasePublicConfig", () => {
  it("prefers the publishable key and falls back to the anon key", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");

    expect(getSupabasePublicConfig()).toEqual({
      url: "https://project.supabase.co",
      key: "publishable-key",
    });

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    expect(getSupabasePublicConfig().key).toBe("anon-key");
  });

  it("reports missing URL and both missing public keys explicitly", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");

    expect(() => getSupabasePublicConfig()).toThrow(
      SupabaseConfigurationError,
    );
    expect(() => getSupabasePublicConfig()).toThrow(
      "NEXT_PUBLIC_SUPABASE_URL",
    );
    expect(() => getSupabasePublicConfig()).toThrow(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  });
});
