/**
 * Couche d'accès aux notes côté navigateur.
 *
 * Toutes les requêtes passent par l'API FastAPI :
 * GET/POST /matieres, GET /trimestres, GET /notes, POST /notes. Le jeton
 * Supabase de la session est transmis en « Authorization: Bearer » : le
 * backend le valide puis le transmet à PostgREST, où les policies RLS
 * s'appliquent (un élève ne lit et n'écrit QUE ses propres notes).
 *
 * Aucune validation métier ici : elle reste côté backend.
 */

import { appelApi } from "@/lib/api/client";
import type { Calendrier } from "@/lib/ecole/benin";

// ---------------------------------------------------------------- Types publics

/** Option du menu « matière » (référentiel global). */
export type MatiereOption = {
  id: string;
  nom: string;
  code: string | null;
};

/** Option du menu « trimestre » (rattaché à la classe de l'élève). */
export type TrimestreOption = {
  id: string;
  nom: string;
  dateDebut: string | null;
  dateFin: string | null;
  /** Rempli pour une période d'office de l'année en cours (élève sans école). */
  calendrier?: Calendrier | null;
  rang?: number | null;
};

/** Note telle qu'affichée dans l'interface. */
export type NoteDetail = {
  id: string;
  valeur: number;
  coefficient: number;
  typeEvaluation: string;
  dateEvaluation: string;
  commentaire: string | null;
  matiereId: string;
  trimestreId: string | null;
};

/** Filtres applicables à la liste de notes. */
export type FiltresNotes = {
  matiereId?: string;
  trimestreId?: string;
};

/** Libellé libre du type d'évaluation, limité côté API à 50 caractères. */
export type TypeEvaluation = string;

export type PayloadNouvelleNote = {
  matiereId: string;
  trimestreId: string | null;
  valeur: number;
  typeEvaluation: TypeEvaluation;
  coefficient: number;
  commentaire: string | null;
};



// ------------------------------------------------------------ Bus de mise à jour

/**
 * Mini bus d'événements interne : permet à la liste de notes de se
 * rafraîchir quand le formulaire vient de créer une note, sans couplage
 * direct entre les deux composants clients.
 */
const auditeurs = new Set<() => void>();

/** Notifie les abonnés qu'une note vient d'être créée. */
export function emettreMiseAJourNotes(): void {
  for (const auditeur of auditeurs) {
    auditeur();
  }
}

/** Abonne un composant aux mises à jour ; renvoie la fonction de désabonnement. */
export function souscrireAuxMisesAJourNotes(auditeur: () => void): () => void {
  auditeurs.add(auditeur);
  return () => {
    auditeurs.delete(auditeur);
  };
}

// ------------------------------------------------------------------- Requêtes

type MatiereApi = { id: string; nom: string; code: string | null };

/** Charge le référentiel des matières — GET /matieres (étape 3.1). */
export async function fetchMatieres(): Promise<MatiereOption[]> {
  return appelApi<MatiereApi[]>("/matieres");
}

/** Crée une matière privée pour l'élève connecté — POST /matieres. */
export async function creerMatierePersonnelle(
  nom: string,
): Promise<MatiereOption> {
  return appelApi<MatiereApi>("/matieres", {
    method: "POST",
    body: JSON.stringify({ nom }),
  });
}

type TrimestreApi = {
  id: string;
  classe_id: string | null;
  nom: string;
  date_debut: string | null;
  date_fin: string | null;
  calendrier?: Calendrier | null;
  rang?: number | null;
};

function versTrimestreOption(ligne: TrimestreApi): TrimestreOption {
  return {
    id: ligne.id,
    nom: ligne.nom,
    dateDebut: ligne.date_debut,
    dateFin: ligne.date_fin,
    calendrier: ligne.calendrier ?? null,
    rang: ligne.rang ?? null,
  };
}

/** Charge les périodes accessibles à l'élève — GET /trimestres. */
export async function fetchTrimestres(): Promise<TrimestreOption[]> {
  const lignes = await appelApi<TrimestreApi[]>("/trimestres");
  return lignes.map(versTrimestreOption);
}

/** Passe aux trimestres ou aux semestres ; les notes suivent — PUT /trimestres/calendrier. */
export async function choisirCalendrier(calendrier: Calendrier): Promise<TrimestreOption[]> {
  const lignes = await appelApi<TrimestreApi[]>("/trimestres/calendrier", {
    method: "PUT",
    body: JSON.stringify({ calendrier }),
  });
  return lignes.map(versTrimestreOption);
}

/** Crée une période personnelle pour l'élève connecté — POST /trimestres. */
export async function creerTrimestrePersonnel(
  nom: string,
  dateDebut: string | null,
  dateFin: string | null,
): Promise<TrimestreOption> {
  const ligne = await appelApi<TrimestreApi>("/trimestres", {
    method: "POST",
    body: JSON.stringify({
      nom,
      date_debut: dateDebut,
      date_fin: dateFin,
    }),
  });
  return versTrimestreOption(ligne);
}

type NoteApi = {
  id: string;
  eleve_id: string;
  matiere_id: string;
  trimestre_id: string | null;
  valeur: number;
  coefficient: number;
  date_evaluation: string;
  type_evaluation: string;
  commentaire: string | null;
};

function versNoteDetail(ligne: NoteApi): NoteDetail {
  return {
    id: ligne.id,
    valeur: Number(ligne.valeur),
    coefficient: Number(ligne.coefficient),
    typeEvaluation: ligne.type_evaluation,
    dateEvaluation: ligne.date_evaluation,
    commentaire: ligne.commentaire,
    matiereId: ligne.matiere_id,
    trimestreId: ligne.trimestre_id,
  };
}

/**
 * Charge les notes de l'élève connecté, filtrables par matière et/ou
 * trimestre — GET /notes (étape 3.2).
 */
export async function fetchNotes(
  filtres: FiltresNotes = {},
): Promise<NoteDetail[]> {
  const parametres = new URLSearchParams();
  if (filtres.matiereId) parametres.set("matiere_id", filtres.matiereId);
  if (filtres.trimestreId) parametres.set("trimestre_id", filtres.trimestreId);

  const suffixe = parametres.size > 0 ? `?${parametres.toString()}` : "";
  const lignes = await appelApi<NoteApi[]>(`/notes${suffixe}`);
  return lignes.map(versNoteDetail);
}

/**
 * Crée une note pour l'élève connecté et renvoie sa représentation
 * détaillée — POST /notes (étape 3.2). Aucune validation métier ici :
 * l'échelle 0-20, la matière/trimestre valides et les droits sont
 * appliqués par le backend, dont les erreurs sont affichées telles quelles.
 */
export async function creerNote(
  payload: PayloadNouvelleNote,
): Promise<NoteDetail> {
  const ligne = await appelApi<NoteApi>("/notes", {
    method: "POST",
    body: JSON.stringify({
      matiere_id: payload.matiereId,
      trimestre_id: payload.trimestreId,
      valeur: payload.valeur,
      coefficient: payload.coefficient,
      type_evaluation: payload.typeEvaluation,
      commentaire: payload.commentaire,
    }),
  });
  return versNoteDetail(ligne);
}

/** Supprime une note appartenant à l'élève connecté — DELETE /notes/{id}. */
export async function supprimerNote(id: string): Promise<void> {
  await appelApi<void>(`/notes/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}


