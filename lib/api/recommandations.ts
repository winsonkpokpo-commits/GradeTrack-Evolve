import { appelApi } from "@/lib/api/client";

export type Recommandation = {
  id: string;
  type: "conseil" | "alerte";
  titre: string;
  contenu: string;
  matiere_nom: string | null;
  moyenne: number | null;
  /** La prochaine moyenne à atteindre ; null au plus haut niveau. */
  cible: number | null;
  action: { texte: string; lien: string };
};

/** Les conseils de l'élève connecté, calculés à partir de ses dernières notes. */
export function fetchRecommandations(): Promise<Recommandation[]> {
  return appelApi("/recommandations");
}
