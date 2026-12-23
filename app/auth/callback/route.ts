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
  // Les liens de confirmation e-mail arrivent ici avec flow=email (emailRedirectTo).
  const fluxEmail = request.nextUrl.searchParams.get("flow") === "email";
  const codeErreur = fluxEmail ? "email_link" : "google";
  const code = request.nextUrl.searchParams.get("code");
  if (!code) {
    loginUrl.searchParams.set("auth_error", codeErreur);
    return NextResponse.redirect(loginUrl);
  }

  let supabase: Awaited<ReturnType<typeof createClient>>;
  try {
    supabase = await createClient();
  } catch (error) {
    if (!(error instanceof SupabaseConfigurationError)) throw error;
    console.error("Supabase auth configuration is incomplete:", error.message);
    loginUrl.searchParams.set("auth_error", "configuration");
    return NextResponse.redirect(loginUrl);
  }

  let exchangeResult: Awaited<
    ReturnType<typeof supabase.auth.exchangeCodeForSession>
  >;
  try {
    exchangeResult = await supabase.auth.exchangeCodeForSession(code);
  } catch (exchangeError) {
    console.error("Unable to complete the auth code exchange.", exchangeError);
    loginUrl.searchParams.set("auth_error", codeErreur);
    return NextResponse.redirect(loginUrl);
  }
  const { data, error } = exchangeResult;
  if (error) {
    console.error("Unable to complete the auth code exchange.", error.message);
    loginUrl.searchParams.set("auth_error", codeErreur);
    return NextResponse.redirect(loginUrl);
  }

  const demandeOnboardingAdmin =
    request.nextUrl.searchParams.get("type_compte") === "admin_etablissement";
  if (demandeOnboardingAdmin) {
    let metadataError: Error | null = null;
    try {
      const result = await supabase.auth.updateUser({
        data: { type_compte: "admin_etablissement" },
      });
      metadataError = result.error;
      // Le jeton porte encore les anciennes informations du compte : on le renouvelle.
      if (!metadataError) metadataError = (await supabase.auth.refreshSession()).error;
    } catch (error) {
      console.error("Unable to save Google admin onboarding intent.", error);
      metadataError = error instanceof Error ? error : new Error(String(error));
    }

    if (metadataError) {
      console.error(
        "Unable to save Google admin onboarding intent.",
        metadataError.message,
      );
      try {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          console.error(
            "Unable to clear the failed Google session.",
            signOutError.message,
          );
        }
      } catch (signOutError) {
        console.error("Unable to clear the failed Google session.", signOutError);
      }
      loginUrl.searchParams.set("auth_error", "google");
      return NextResponse.redirect(loginUrl);
    }
  }

  const onboardingAdmin =
    demandeOnboardingAdmin ||
    data.user.user_metadata?.type_compte === "admin_etablissement";
  const destination = new URL(
    onboardingAdmin ? "/administration/onboarding" : "/dashboard",
    siteUrl,
  );
  destination.searchParams.set("auth_attempt", fluxEmail ? "email" : "google");
  return NextResponse.redirect(destination);
}
