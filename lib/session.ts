import { cache } from "react";

import { toUserRole, type UserRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/**
 * Helpers côté serveur pour lire la session depuis les Server Components.
 */

export type SessionUser = {
  id: string;
  email: string | undefined;
  role: UserRole;
  prenom?: string;
};

/** Renvoie l'utilisateur connecté, ou null si aucun. Lu une seule fois par page. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  // Signature vérifiée sur place avec les clés publiques du projet.
  const { data } = await supabase.auth.getClaims();
  if (!data) return null;
  const { sub: id, email, app_metadata: metadonnees } = data.claims;
  const { data: profil, error } = await supabase
    .from("utilisateur")
    .select("role, prenom")
    .eq("id", id)
    .maybeSingle()
    .overrideTypes<{ role: string; prenom: string | null }, { merge: false }>();
  if (error) {
    throw new Error(`Impossible de charger le rôle du compte : ${error.message}`);
  }

  return {
    id,
    email: email || undefined,
    role: toUserRole(profil?.role ?? metadonnees?.role),
    prenom: profil?.prenom?.trim() || undefined,
  };
});