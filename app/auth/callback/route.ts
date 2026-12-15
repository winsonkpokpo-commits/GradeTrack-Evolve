import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  if (!configuredSiteUrl) {
    console.error("NEXT_PUBLIC_SITE_URL is required for Google OAuth.");
    return NextResponse.json(
      { error: "La connexion Google n’est pas configurée." },
      { status: 500 },
    );
  }

  let siteUrl: URL;
  try {
    siteUrl = new URL(configuredSiteUrl);
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    console.error("NEXT_PUBLIC_SITE_URL must be an absolute URL.");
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

  return NextResponse.redirect(new URL("/", siteUrl));
}
