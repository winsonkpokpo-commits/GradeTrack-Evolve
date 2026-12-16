import { NextResponse, type NextRequest } from "next/server";

import { getAuthSiteUrl } from "@/lib/auth/site-url";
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

  const supabase = await createClient();
  const callbackUrl = new URL("/auth/callback", siteUrl);
  if (
    request.nextUrl.searchParams.get("type_compte") === "admin_etablissement"
  ) {
    callbackUrl.searchParams.set("type_compte", "admin_etablissement");
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString(),
    },
  });

  if (error || !data.url) {
    console.error("Unable to start Google OAuth.", error?.message ?? "Missing OAuth URL.");
    const loginUrl = new URL("/login", siteUrl);
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(data.url);
}
