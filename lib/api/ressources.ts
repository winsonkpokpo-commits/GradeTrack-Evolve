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

// Tolère une API déployée avant 0027 (sans matières ni niveaux).
function completerRessource(ressource: Ressource): Ressource {
  return {
    ...ressource,
    tags: ressource.tags ?? [],
    matieres: ressource.matieres ?? [],
    niveaux: ressource.niveaux ?? [],
  };
}

export async function fetchRessources(): Promise<Ressource[]> {
  const ressources = await appelApi<Ressource[]>("/ressources");
  return ressources.map(completerRessource);
}

export async function fetchSuggestionsRessources(): Promise<SuggestionRessources[]> {
  const suggestions = await appelApi<SuggestionRessources[]>("/ressources/suggestions");
  return suggestions.map((suggestion) => ({
    ...suggestion,
    ressources: suggestion.ressources.map(completerRessource),
  }));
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
