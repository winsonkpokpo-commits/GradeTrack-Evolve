import { appelApi } from "@/lib/api/client";

export type Seance = {
  id: string;
  matiere_id: string;
  matiere: string;
  jour: string;
  contenu: string | null;
  travail: string | null;
  a_rendre_le: string | null;
  modifiable: boolean;
};

export type DocumentFamille = {
  id: string;
  matiere_id: string;
  matiere: string;
  titre: string;
  /** Un lien ou un texte, jamais les deux. */
  url: string | null;
  contenu: string | null;
  le: string;
  /** Résumé, fiches et quiz envoyés par le professeur ; null sinon. */
  cours?: (TailleCours & { carnet_id: string | null }) | null;
};

type TailleCours = { nb_points: number; nb_fiches: number; nb_questions: number };

export type Cahier = {
  /** Matières où le compte connecté peut écrire. */
  matieres: { matiere_id: string; nom: string }[];
  seances: Seance[];
  documents: (Omit<DocumentFamille, "cours"> & {
    modifiable: boolean;
    /** `publie_le` null : à relire. */
    cours?: (TailleCours & { publie_le: string | null; nb_eleves: number }) | null;
  })[];
};

export type SaisieCahier = {
  matiere_id: string;
  jour: string;
  contenu: string | null;
  travail: string | null;
  a_rendre_le: string | null;
};

export type Travail = {
  id: string;
  matiere: string;
  travail: string;
  a_rendre_le: string;
  donne_le: string;
  fait: boolean;
};

export type MonCahier = {
  travaux: Travail[];
  seances: { id: string; matiere: string; jour: string; contenu: string }[];
  documents: DocumentFamille[];
};

export type AnnoncesEcole = {
  etablissement_id: string;
  etablissement: string;
  peut_publier: boolean;
  classes: { id: string; nom: string }[];
  niveaux: string[];
  annonces: {
    id: string;
    titre: string;
    message: string;
    classe: string | null;
    niveau: string | null;
    le: string;
  }[];
};

const e = encodeURIComponent;
const envoyer = <T>(chemin: string, method: string, corps?: unknown) =>
  appelApi<T>(chemin, { method, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });

export const fetchCahier = (classeId: string) => appelApi<Cahier>(`/classes/${e(classeId)}/cahier`);

export const enregistrerCahier = (classeId: string, saisie: SaisieCahier) =>
  envoyer<{ id: string }>(`/classes/${e(classeId)}/cahier`, "PUT", saisie);

export const supprimerCahier = (id: string) => envoyer<void>(`/cahier/${e(id)}`, "DELETE");

export const ajouterDocument = (
  classeId: string,
  document: { matiere_id: string; titre: string; url: string | null; contenu: string | null },
) => envoyer<{ id: string }>(`/classes/${e(classeId)}/documents`, "POST", document);

export const supprimerDocument = (id: string) => envoyer<void>(`/documents-classe/${e(id)}`, "DELETE");

/** Cahier de l'élève connecté ou, avec `eleveId`, d'un enfant suivi. */
export const fetchMonCahier = (eleveId?: string) =>
  appelApi<MonCahier>(`/mon-cahier${eleveId ? `?eleve_id=${e(eleveId)}` : ""}`);

export const cocherTravail = (id: string, fait: boolean) =>
  envoyer<void>(`/mon-cahier/travaux/${e(id)}`, "PUT", { fait });

export const fetchAnnonces = () => appelApi<AnnoncesEcole[]>("/annonces");

export const publierAnnonce = (
  etablissementId: string,
  annonce: { classe_id: string | null; niveau: string | null; titre: string; message: string },
) => envoyer<{ id: string }>(`/etablissements/${e(etablissementId)}/annonces`, "POST", annonce);

export const supprimerAnnonce = (id: string) => envoyer<void>(`/annonces/${e(id)}`, "DELETE");
