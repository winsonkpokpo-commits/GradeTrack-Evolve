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

  const loginUrl = new URL("/login", siteUrl);
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    console.error("Unable to complete Google OAuth.", error.message);
    loginUrl.searchParams.set("auth_error", "google");
    return NextResponse.redirect(loginUrl);
  }

  const demandeOnboardingAdmin =
    request.nextUrl.searchParams.get("type_compte") === "admin_etablissement";
  if (demandeOnboardingAdmin) {
    const { error: metadataError } = await supabase.auth.updateUser({
      data: { type_compte: "admin_etablissement" },
    });

    if (metadataError) {
      console.error(
        "Unable to save Google admin onboarding intent.",
        metadataError.message,
      );
      const { error: signOutError } = await supabase.auth.signOut();
      if (signOutError) {
        console.error("Unable to clear the failed Google session.", signOutError.message);
      }
      loginUrl.searchParams.set("auth_error", "google");
      return NextResponse.redirect(loginUrl);
    }
  }

  const onboardingAdmin =
    demandeOnboardingAdmin ||
    data.user.user_metadata?.type_compte === "admin_etablissement";
  return NextResponse.redirect(
    new URL(
      onboardingAdmin ? "/administration/onboarding" : "/dashboard",
      siteUrl,
    ),
  );
}
