import { NextResponse, type NextRequest } from "next/server";

import { getAuthSiteUrl } from "@/lib/auth/site-url";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  let siteUrl: URL | null;
  try {
    siteUrl = getAuthSiteUrl();
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    console.error("NEXT_PUBLIC_SITE_URL must be an absolute URL.");
    return NextResponse.json(
      { error: "La connexion Google n’est pas configurée." },
      { status: 500 },
    );
  }

  if (!siteUrl) {
    console.error("NEXT_PUBLIC_SITE_URL is required for Google OAuth.");
    return NextResponse.json(
      { error: "La connexion Google n’est pas configurée." },
      { status: 500 },
    );
  }

  const loginUrl = new URL("/login", siteUrl);
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Unable to complete Google OAuth.", error.message);
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.redirect(new URL("/dashboard", siteUrl));
}
