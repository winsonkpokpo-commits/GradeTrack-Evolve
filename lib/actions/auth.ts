"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getRoleHomePath, isUserRole, toUserRole } from "@/lib/auth";
import { getAuthSiteUrl } from "@/lib/auth/site-url";
import { signupErrorMessage } from "@/lib/auth/signup-errors";
import { SupabaseConfigurationError } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";

export type AuthState = {
  error: string | null;
  success?: string | null;
};

const initialState: AuthState = { error: null };
const configurationError =
  "Le service d’authentification est mal configuré. Contactez le support.";

async function createAuthClient() {
  try {
    return await createClient();
  } catch (error) {
    if (!(error instanceof SupabaseConfigurationError)) throw error;
    console.error("Supabase auth configuration is incomplete:", error.message);
    return null;
  }
}

export async function login(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const supabase = await createAuthClient();
  if (!supabase) return { error: configurationError };

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email et mot de passe sont obligatoires." };
  }

  let result;
  try {
    result = await supabase.auth.signInWithPassword({ email, password });
  } catch (error) {
    console.error("Supabase sign in request failed:", error);
    return {
      error: "Impossible de joindre le service de connexion. Réessayez plus tard.",
    };
  }
  const { data, error } = result;

  if (error) {
    return { error: "Identifiants invalides. Veuillez réessayer." };
  }
  if (!data.session) {
    return {
      error: "Aucune session n’a été créée. Vérifiez votre adresse e-mail et réessayez.",
    };
  }

  let profilResult;
  try {
    profilResult = await supabase
      .from("utilisateur")
      .select("role")
      .eq("id", data.user.id)
      .maybeSingle()
      .overrideTypes<{ role: string }, { merge: false }>();
  } catch (error) {
    console.error("Unable to load role after sign in:", error);
    return {
      error: "Connexion réussie, mais le profil est indisponible. Réessayez.",
    };
  }
  const { data: profil, error: erreurProfil } = profilResult;
  if (erreurProfil) {
    console.error("Unable to load role after sign in:", erreurProfil.message);
    return { error: "Connexion réussie, mais le profil est indisponible. Réessayez." };
  }

  revalidatePath("/", "layout");
  const roleValue = profil?.role ?? data.user.app_metadata?.role;
  if (!isUserRole(roleValue)) {
    return {
      error: "Connexion réussie, mais le profil du compte est introuvable. Contactez le support.",
    };
  }
  const role = toUserRole(roleValue);
  if (
    role === "eleve" &&
    data.user.user_metadata?.type_compte === "admin_etablissement"
  ) {
    redirect("/administration/onboarding?auth_attempt=email");
  }
  redirect(`${getRoleHomePath(role)}?auth_attempt=email`);
}

/**
 * Le rôle utilisateur reste élève jusqu'à l'onboarding SQL sécurisé.
 * Le type admin demandé n'accorde aucun privilège via les métadonnées publiques.
 */
export async function signup(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const supabase = await createAuthClient();
  if (!supabase) return { error: configurationError };

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const nom = String(formData.get("nom") ?? "").trim();
  const prenom = String(formData.get("prenom") ?? "").trim();
  const typeCompte = String(formData.get("type_compte") ?? "eleve");

  if (
    !email ||
    !password ||
    !nom ||
    !prenom ||
    !["eleve", "admin_etablissement"].includes(typeCompte)
  ) {
    return { error: "Tous les champs sont obligatoires." };
  }
  if (typeCompte === "eleve" && formData.get("accord") !== "on") {
    return { error: "Confirmez votre âge ou l’accord d’un parent." };
  }

  // Sans emailRedirectTo, Supabase renvoie le lien de confirmation vers la
  // « Site URL », ou le code n'est jamais echange contre une session.
  const siteUrl = getAuthSiteUrl();
  const emailRedirectTo = siteUrl
    ? new URL("/auth/callback?flow=email", siteUrl).toString()
    : undefined;

  let result;
  try {
    result = await supabase.auth.signUp({
      email,
      password,
      options: {
        ...(emailRedirectTo ? { emailRedirectTo } : {}),
        data: {
          nom,
          prenom,
          role: "eleve",
          type_compte: typeCompte,
        },
      },
    });
  } catch (error) {
    console.error("Supabase signup request failed:", error);
    return {
      error: "Impossible de joindre le service d’inscription. Réessayez plus tard.",
    };
  }
  const { data, error } = result;

  if (error) {
    console.error("Supabase signup failed:", error.message);
    return { error: signupErrorMessage(error) };
  }

  revalidatePath("/", "layout");

  if (data.session) {
    redirect(
      typeCompte === "admin_etablissement"
        ? "/administration/onboarding?auth_attempt=email"
        : "/dashboard?auth_attempt=email",
    );
  }

  return {
    ...initialState,
    success:
      "Compte créé. Un e-mail de confirmation vous a été envoyé ; connectez-vous après validation.",
  };
}

export async function logout(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Aucune page du compte quitté ne reste en mémoire dans le navigateur.
  revalidatePath("/", "layout");
  redirect("/login");
}