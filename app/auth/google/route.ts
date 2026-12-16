import { NextResponse, type NextRequest } from "next/server";

import { getAuthSiteUrl } from "@/lib/auth/site-url";
import { SupabaseConfigurationError } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  let siteUrl: URL | null;
  try {
    siteUrl = getAuthSiteUrl();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    console.error("The configured OAuth site URL must be an absolute URL.");
    return NextResponse.json(
      { error: "La connexion Google n’est pas configurée." },
      { status: 500 },
    );
  }

  if (!siteUrl) {
    console.error("An OAuth site URL is required for Google OAuth.");
    return NextResponse.json(
      { error: "La connexion Google n’est pas configurée." },
      { status: 500 },
    );
  }

  const loginUrl = new URL("/login", siteUrl);
  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
  } catch (error) {
    if (!(error instanceof SupabaseConfigurationError)) throw error;
    console.error("Supabase auth configuration is incomplete:", error.message);
    loginUrl.searchParams.set("auth_error", "configuration");
    return NextResponse.redirect(loginUrl);
  }

  const callbackUrl = new URL("/auth/callback", siteUrl);
  if (
    request.nextUrl.searchParams.get("type_compte") === "admin_etablissement"
  ) {
    callbackUrl.searchParams.set("type_compte", "admin_etablissement");
  }

  let oauthResult: Awaited<
    ReturnType<typeof supabase.auth.signInWithOAuth>
  >;
  try {
    oauthResult = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callbackUrl.toString(),
      },
    });
  } catch (oauthError) {
    console.error("Unable to start Google OAuth.", oauthError);
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }
  const { data, error } = oauthResult;

  if (error || !data.url) {
    console.error("Unable to start Google OAuth.", error?.message ?? "Missing OAuth URL.");
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(data.url);
}
