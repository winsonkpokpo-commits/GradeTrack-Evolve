"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getRoleHomePath, toUserRole } from "@/lib/auth";
import { signupErrorMessage } from "@/lib/auth/signup-errors";
import { createClient } from "@/lib/supabase/server";

export type AuthState = {
  error: string | null;
  success?: string | null;
};

const initialState: AuthState = { error: null };

export async function login(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const supabase = await createClient();

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!email || !password) {
    return { error: "Email et mot de passe sont obligatoires." };
  }

  const { data, error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    return { error: "Identifiants invalides. Veuillez réessayer." };
  }

  const { data: profil, error: erreurProfil } = await supabase
    .from("utilisateur")
    .select("role")
    .eq("id", data.user.id)
    .maybeSingle()
    .overrideTypes<{ role: string }, { merge: false }>();
  if (erreurProfil) {
    console.error("Unable to load role after sign in:", erreurProfil.message);
    return { error: "Connexion réussie, mais le profil est indisponible. Réessayez." };
  }

  revalidatePath("/", "layout");
  const role = toUserRole(profil?.role ?? data.user.app_metadata?.role);
  if (
    role === "eleve" &&
    data.user.user_metadata?.type_compte === "admin_etablissement"
  ) {
    redirect("/administration/onboarding");
  }
  redirect(getRoleHomePath(role));
}

/**
 * Le rôle utilisateur reste élève jusqu'à l'onboarding SQL sécurisé.
 * Le type admin demandé n'accorde aucun privilège via les métadonnées publiques.
 */
export async function signup(
  _prev: AuthState,
  formData: FormData,
): Promise<AuthState> {
  const supabase = await createClient();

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

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        nom,
        prenom,
        role: "eleve",
        type_compte: typeCompte,
      },
    },
  });

  if (error) {
    console.error("Supabase signup failed:", error.message);
    return { error: signupErrorMessage(error) };
  }

  revalidatePath("/", "layout");

  if (data.session) {
    redirect(
      typeCompte === "admin_etablissement"
        ? "/administration/onboarding"
        : "/dashboard",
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
  redirect("/login");
}