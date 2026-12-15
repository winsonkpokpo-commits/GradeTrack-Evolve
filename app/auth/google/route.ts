import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";

export async function GET() {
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

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: new URL("/auth/callback", siteUrl).toString(),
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
