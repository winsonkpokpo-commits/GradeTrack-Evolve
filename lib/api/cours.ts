import { appelApi } from "@/lib/api/client";

/** `passage` : numéro du passage du cours d'où vient l'élément. */
type Relie = { passage: number | null };

export type ContenuCours = {
  resume: string;
  points: ({ texte: string } & Relie)[];
  termes: ({ terme: string; definition: string } & Relie)[];
  questions: string[];
  fiches: ({ recto: string; verso: string } & Relie)[];
  quiz: ({
    type: "qcm" | "vrai_faux" | "reponse_courte";
    enonce: string;
    choix: string[];
    reponses_acceptees: string[];
    explication: string | null;
  } & Relie)[];
};

export type CoursClasse = {
  document_id: string;
  matiere: string;
  titre: string;
  contenu: string | null;
  modifiable: boolean;
  /** null : les élèves ne le voient pas encore. */
  publie_le: string | null;
  /** null : pas encore préparé. */
  cours: ContenuCours | null;
};

/** Même borne que l'API. */
export const TEXTE_COURS_MAX = 20_000;

const base = (documentId: string) => `/documents-classe/${encodeURIComponent(documentId)}`;

export const fetchCours = (documentId: string) => appelApi<CoursClasse>(`${base(documentId)}/cours`);

/** L'IA lit le cours une seule fois pour toute la classe. */
export const preparerCours = (documentId: string) =>
  appelApi<CoursClasse>(`${base(documentId)}/cours`, { method: "POST" });

export const corrigerCours = (documentId: string, cours: ContenuCours) =>
  appelApi<void>(`${base(documentId)}/cours`, { method: "PUT", body: JSON.stringify(cours) });

export const envoyerCours = (documentId: string) =>
  appelApi<void>(`${base(documentId)}/cours/envoi`, { method: "POST" });

/** Copie le cours préparé dans le carnet de l'élève, sans IA. */
export const recupererCours = (documentId: string) =>
  appelApi<{ carnet_id: string }>(`${base(documentId)}/carnet`, { method: "POST" });

/** Recopie une page photographiée ; la photo n'est pas gardée. */
export function lirePhotoCours(classeId: string, matiereId: string, photo: Blob): Promise<{ titre: string; texte: string }> {
  const corps = new FormData();
  corps.set("photo", photo, "page.jpg");
  return appelApi(`/classes/${encodeURIComponent(classeId)}/matieres/${encodeURIComponent(matiereId)}/photos/lire`, {
    method: "POST",
    body: corps,
  });
}

/** Texte d'un PDF ; le fichier n'est pas gardé. */
export function lirePdfCours(fichier: File): Promise<{ texte: string; coupe: boolean }> {
  const corps = new FormData();
  corps.set("fichier", fichier);
  return appelApi("/cours/texte-pdf", { method: "POST", body: corps });
}
