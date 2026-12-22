import { appelApi } from "@/lib/api/client";

export type Ressource = {
  id: string;
  titre: string;
  url: string;
  categorie: string | null;
  description: string | null;
  matiere_id: string | null;
  tags: string[];
  /** Codes du référentiel (MAT, FRA, PHC…) ; vide = toutes matières. */
  matieres: string[];
  /** Niveaux (6e … Tle) ; vide = tous niveaux. */
  niveaux: string[];
  feedback_utile: boolean | null;
};

export type SuggestionRessources = {
  matiere_id: string;
  matiere_nom: string;
  code: string;
  moyenne: number;
  ressources: Ressource[];
};

export type FeedbackRessource = {
  id: string;
  ressource_id: string;
  utile: boolean;
};

export async function fetchRessources(): Promise<Ressource[]> {
  return appelApi("/ressources");
}

export async function fetchSuggestionsRessources(): Promise<SuggestionRessources[]> {
  return appelApi("/ressources/suggestions");
}

export async function enregistrerFeedbackRessource(
  ressourceId: string,
  utile: boolean,
): Promise<FeedbackRessource> {
  return appelApi(
    `/ressources/${encodeURIComponent(ressourceId)}/feedback`,
    {
      method: "POST",
      body: JSON.stringify({ utile }),
    },
  );
}
