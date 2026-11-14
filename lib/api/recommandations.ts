import { appelApi } from "@/lib/api/client";

export type Recommandation = {
  id: string;
  type: "rappel" | "conseil" | "ressource" | "alerte";
  titre: string | null;
  contenu: string;
  priorite: "basse" | "normale" | "haute";
  statut: "non_lue" | "lue" | "archivee";
  createdAt: string | null;
};

type RecommandationApi = Omit<Recommandation, "createdAt"> & {
  created_at: string | null;
};

function versRecommandation(ligne: RecommandationApi): Recommandation {
  return {
    id: ligne.id,
    type: ligne.type,
    titre: ligne.titre,
    contenu: ligne.contenu,
    priorite: ligne.priorite,
    statut: ligne.statut,
    createdAt: ligne.created_at,
  };
}

/** Charge les recommandations persistées de l'élève connecté. */
export async function fetchRecommandations(): Promise<Recommandation[]> {
  const lignes = await appelApi<RecommandationApi[]>("/recommandations");
  return lignes.map(versRecommandation);
}

/** Génère les recommandations déterministes de l'élève connecté. */
export async function genererRecommandations(): Promise<Recommandation[]> {
  const lignes = await appelApi<RecommandationApi[]>(
    "/recommandations/generer",
    { method: "POST" },
  );
  return lignes.map(versRecommandation);
}
