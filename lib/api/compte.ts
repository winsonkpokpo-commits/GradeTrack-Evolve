import { appelApi } from "@/lib/api/client";

export const CONFIRMATION_SUPPRESSION = "SUPPRIMER";

/** Supprime définitivement le compte connecté (élève ou parent) et toutes ses données. */
export function supprimerMonCompte(confirmation: string): Promise<void> {
  return appelApi("/compte/supprimer", {
    method: "POST",
    body: JSON.stringify({ confirmation }),
  });
}
