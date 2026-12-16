export class SupabaseConfigurationError extends Error {
  constructor(readonly invalidVariables: string[]) {
    super(
      `Supabase configuration is missing or invalid: ${invalidVariables.join(", ")}`,
    );
    this.name = "SupabaseConfigurationError";
  }
}

export function getSupabasePublicConfig(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const key = publishableKey || anonKey;
  const invalidVariables: string[] = [];

  if (!url) {
    invalidVariables.push("NEXT_PUBLIC_SUPABASE_URL");
  } else {
    try {
      const parsedUrl = new URL(url);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        invalidVariables.push("NEXT_PUBLIC_SUPABASE_URL");
      }
    } catch {
      invalidVariables.push("NEXT_PUBLIC_SUPABASE_URL");
    }
  }

  if (!key) {
    invalidVariables.push(
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY or NEXT_PUBLIC_SUPABASE_ANON_KEY",
    );
  }

  if (invalidVariables.length > 0) {
    throw new SupabaseConfigurationError(invalidVariables);
  }

  return { url: url!, key: key! };
}
