import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { isAuthSessionMissingError } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import {
  getSupabasePublicConfig,
  SupabaseConfigurationError,
} from "@/lib/supabase/config";
import type { Database } from "@/types/database";
import {
  getRoleHomePath,
  isProtectedPath,
  isUserRole,
  PUBLIC_PATHS,
  toUserRole,
} from "@/lib/auth";
import { COOKIE_CLASSE, DUREE_COOKIE_CLASSE, lienClasse, lireCodeClasse } from "@/lib/ecole/lien-classe";

/**
 * Rafraîchit la session Supabase et applique la protection des routes :
 *  - non connecté + route protégée (ou racine)  -> redirection /login avec motif
 *  - connecté + /login|/inscription|/          -> redirection vers la page du rôle
 *  - connecté + page d'un autre rôle           -> redirection vers sa propre page
 *  - QR code d'une classe sans session         -> la classe est gardée pendant la connexion
 */
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { pathname } = request.nextUrl;
  const isPublicPath = (PUBLIC_PATHS as readonly string[]).includes(pathname);
  const classeScannee =
    pathname === "/ecole" ? lireCodeClasse(request.nextUrl.searchParams.get("classe")) : null;
  const redirect = (
    path: string,
    searchParams?: Record<string, string>,
  ) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    for (const [key, value] of Object.entries(searchParams ?? {})) {
      url.searchParams.set(key, value);
    }
    if (path === "/login" && classeScannee) {
      url.searchParams.set("invitation", "classe");
      const reponse = NextResponse.redirect(url);
      reponse.cookies.set(COOKIE_CLASSE, classeScannee, {
        httpOnly: true,
        maxAge: DUREE_COOKIE_CLASSE,
        path: "/",
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
      });
      return reponse;
    }
    return NextResponse.redirect(url);
  };

  // Filet de securite : un code d'auth arrive a la racine (repli Supabase sur
  // la « Site URL ») est transmis au callback qui l'echange contre une session.
  if (pathname === "/" && request.nextUrl.searchParams.has("code")) {
    const callbackUrl = request.nextUrl.clone();
    callbackUrl.pathname = "/auth/callback";
    return NextResponse.redirect(callbackUrl);
  }

  let supabaseConfig: ReturnType<typeof getSupabasePublicConfig>;
  try {
    supabaseConfig = getSupabasePublicConfig();
  } catch (error) {
    if (!(error instanceof SupabaseConfigurationError)) throw error;
    console.error("Supabase auth configuration is incomplete:", error.message);
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "configuration" });
  }

  const supabase = createServerClient<Database>(
    supabaseConfig.url,
    supabaseConfig.key,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT : ne pas insérer de logique entre createServerClient et getClaims()
  // (recommandation @supabase/ssr pour éviter des déconnexions aléatoires).
  // getClaims() renouvelle la session si besoin et vérifie la signature du jeton
  // avec les clés publiques, sans aller-retour vers Supabase Auth.
  let user;
  let authError: Error | null = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    user = data
      ? {
          id: data.claims.sub,
          app_metadata: data.claims.app_metadata,
          user_metadata: data.claims.user_metadata,
        }
      : null;
    authError = error;
  } catch (error) {
    console.error("Unable to validate the Supabase session:", error);
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "session" });
  }
  // Aucune session : visiteur non connecte, pas une erreur.
  if (authError && isAuthSessionMissingError(authError)) {
    user = null;
    authError = null;
  }
  if (authError) {
    console.error("Unable to validate the Supabase session:", authError.message);
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "session" });
  }

  // 1. Utilisateur non connecté -> /login (sauf pages publiques).
  if (!user) {
    if (isPublicPath) return supabaseResponse;
    if (pathname === "/") return redirect("/login");
    const authAttempt = request.nextUrl.searchParams.get("auth_attempt");
    // La page de connexion explique elle-même la classe scannée.
    if (classeScannee) return redirect("/login");
    return redirect("/login", {
      auth_error: authAttempt ? "session" : "required",
    });
  }

  let profilResult;
  try {
    profilResult = await supabase
      .from("utilisateur")
      .select("role")
      .eq("id", user.id)
      .maybeSingle()
      .overrideTypes<{ role: string }, { merge: false }>();
  } catch (error) {
    console.error("Unable to load role in auth middleware:", error);
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "profile" });
  }
  const { data: profil, error: erreurProfil } = profilResult;
  if (erreurProfil) {
    console.error("Unable to load role in auth middleware:", erreurProfil.message);
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "profile" });
  }

  // Le rôle vient du profil RLS, jamais des user_metadata modifiables par le client.
  const roleFromProfile = profil?.role ?? user.app_metadata?.role;
  if (!isUserRole(roleFromProfile)) {
    console.error("No valid application profile was found for the Supabase user.");
    if (isPublicPath) return supabaseResponse;
    return redirect("/login", { auth_error: "profile" });
  }
  const role = toUserRole(roleFromProfile);
  const home = getRoleHomePath(role);
  if (pathname === "/auth/callback") return supabaseResponse;

  const onboardingAdminEnAttente =
    role === "eleve" &&
    user.user_metadata?.type_compte === "admin_etablissement";
  const accesOnboardingAdmin =
    onboardingAdminEnAttente &&
    pathname.startsWith("/administration/onboarding");

  // Classe scannée avant la connexion : l'élève y revient dès sa page d'accueil.
  const classeEnAttente = lireCodeClasse(request.cookies.get(COOKIE_CLASSE)?.value);
  if (
    classeEnAttente &&
    role === "eleve" &&
    !onboardingAdminEnAttente &&
    (pathname === home || pathname === "/" || isPublicPath)
  ) {
    const reponse = NextResponse.redirect(lienClasse(request.nextUrl.origin, classeEnAttente));
    supabaseResponse.cookies.getAll().forEach((cookie) => reponse.cookies.set(cookie));
    reponse.cookies.delete(COOKIE_CLASSE);
    return reponse;
  }

  // 2a. Racine ou page d'auth -> page d'accueil du rôle.
  if (pathname === "/" || isPublicPath) {
    if (onboardingAdminEnAttente) return redirect("/administration/onboarding");
    return redirect(home);
  }

  // 2b. Tentative d'accès à la zone d'un autre rôle -> sa propre page.
  if (
    isProtectedPath(pathname) &&
    !pathname.startsWith(home) &&
    !accesOnboardingAdmin
  ) {
    return redirect(home);
  }

  const authAttempt = request.nextUrl.searchParams.get("auth_attempt");
  if (authAttempt) {
    const cleanUrl = request.nextUrl.clone();
    cleanUrl.searchParams.delete("auth_attempt");
    const cleanResponse = NextResponse.redirect(cleanUrl);
    supabaseResponse.cookies.getAll().forEach((cookie) => {
      cleanResponse.cookies.set(cookie);
    });
    return cleanResponse;
  }

  return supabaseResponse;
}
