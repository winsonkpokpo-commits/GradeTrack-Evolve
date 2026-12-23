import { appelApi } from "@/lib/api/client";
import type { FonctionDirection } from "@/lib/ecole/direction";

export type MembreDirection = {
  utilisateur_id: string;
  nom: string | null;
  prenom: string | null;
  /** Visible du directeur seulement. */
  email: string | null;
  fonction: FonctionDirection;
  est_createur: boolean;
  est_moi: boolean;
};

function chemin(etablissementId: string, utilisateurId?: string): string {
  const base = `/etablissements/${encodeURIComponent(etablissementId)}/equipe`;
  return utilisateurId ? `${base}/${encodeURIComponent(utilisateurId)}` : base;
}

export async function fetchEquipeDirection(etablissementId: string): Promise<MembreDirection[]> {
  return appelApi(chemin(etablissementId));
}

export async function changerFonctionMembre(
  etablissementId: string,
  utilisateurId: string,
  fonction: FonctionDirection,
): Promise<void> {
  await appelApi(chemin(etablissementId, utilisateurId), {
    method: "PUT",
    body: JSON.stringify({ fonction }),
  });
}

export async function retirerMembre(etablissementId: string, utilisateurId: string): Promise<void> {
  await appelApi(chemin(etablissementId, utilisateurId), { method: "DELETE" });
}
