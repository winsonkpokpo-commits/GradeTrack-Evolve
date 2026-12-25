import { appelApi } from "@/lib/api/client";

export type ThemeClasse = { theme: string; matiere: string; niveaux: string[] };

export type CoursTrouve = {
  /** « carnet » : un cours de l'élève ; « classe » : un document partagé par un professeur. */
  origine: "carnet" | "classe";
  carnet_id: string | null;
  carnet_titre: string | null;
  source_id: string | null;
  passage_id: string | null;
  matiere: string | null;
  titre: string;
  /** Mots trouvés entre ⟦ et ⟧. */
  extrait: string | null;
};

export type LienTrouve = {
  titre: string;
  url: string;
  theme: string | null;
  description: string | null;
  matieres: string[];
  niveaux: string[];
};

export type ResultatsRecherche = { correction: string | null; cours: CoursTrouve[]; ressources: LienTrouve[] };

export type PageConseillee = { titre: string; url: string; site: string; raison: string };

export type BlocArticle = { type: "titre" | "sous_titre" | "paragraphe" | "puce" | "image"; texte: string; url: string | null };
export type Article = { titre: string; site: string; url: string; blocs: BlocArticle[] };

export const chercherPartout = (q: string) =>
  appelApi<ResultatsRecherche>(`/recherche?${new URLSearchParams({ q })}`);

export const fetchThemes = () => appelApi<ThemeClasse[]>("/recherche/themes");

/** Compte pour une demande du jour à Eureka, sauf si elle ne trouve rien. */
export const chercherAvecEureka = (demande: string) =>
  appelApi<{ pages: PageConseillee[]; restantes: number }>("/recherche/eureka", {
    method: "POST",
    body: JSON.stringify({ demande }),
  });

export const lireArticle = (url: string) => appelApi<Article>(`/recherche/article?${new URLSearchParams({ url })}`);
