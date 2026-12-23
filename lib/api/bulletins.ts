import { appelApi } from "@/lib/api/client";
import type { EtatMoyenne } from "@/lib/api/moyennes";

export type Distinction = "tableau_honneur" | "encouragements" | "felicitations";
export type Sanction = "avertissement_travail" | "avertissement_conduite" | "blame";
export type Decision = "passe" | "redouble" | "exclu";

export type Groupe = "litteraires" | "scientifiques" | "autres";

export type LigneBulletin = {
  matiere_id: string;
  nom: string;
  /** Absent des bulletins clôturés avant l'arrivée des groupes. */
  groupe?: Groupe | null;
  coefficient: number;
  interrogations: number | null;
  devoirs: number[];
  composition: number | null;
  moyenne: number | null;
  rang: number | null;
  ex_aequo: boolean;
  etat: EtatMoyenne;
  min: number | null;
  max: number | null;
  moyenne_classe: number | null;
  professeur: string | null;
  appreciation: string | null;
  /** Texte du professeur ; vide quand l'appréciation est automatique. */
  appreciation_saisie: string | null;
};

export type ContenuBulletin = {
  ecole: {
    nom: string;
    ville: string | null;
    commune: string | null;
    departement: string | null;
    entete: string | null;
  };
  annee: string | null;
  periode: { rang: number; nom: string; derniere: boolean; calendrier: "trimestre" | "semestre" };
  classe: {
    nom: string;
    niveau: string | null;
    serie: string | null;
    effectif: number;
    professeur_principal: string | null;
    /** Nombre d'élèves classés. */
    classes: number;
    min: number | null;
    max: number | null;
    moyenne: number | null;
  };
  eleve: { nom: string | null; prenom: string | null; date_naissance: string | null; matricule?: string | null };
  matieres: LigneBulletin[];
  /** Moyennes par groupe, pondérées par les coefficients. */
  groupes?: { groupe: Groupe; moyenne: number; coefficients: number }[];
  points: number | null;
  coefficients: number | null;
  moyenne: number | null;
  rang: number | null;
  ex_aequo: boolean;
  etat: EtatMoyenne;
  bilans: { rang_periode: number; nom: string; moyenne: number | null; rang: number | null; ex_aequo: boolean }[];
  /** Seulement à la dernière période. */
  annuelle: { moyenne: number | null; rang: number | null; ex_aequo: boolean; etat: EtatMoyenne } | null;
  appreciation: string | null;
  distinction: Distinction | null;
  sanction: Sanction | null;
  decision: Decision | null;
  heures_absence: number | null;
};

export type BulletinEleve = {
  inscription_id: string;
  contenu: ContenuBulletin;
  /** null : distinction proposée d'après la moyenne. */
  distinction_choisie: "aucune" | Distinction | null;
  /** null : heures calculées d'après les appels. */
  heures_saisies: number | null;
};

export type ReglagesBulletins = {
  entete: string | null;
  tableau_honneur: number;
  encouragements: number;
  felicitations: number;
  passage: number;
};

export type BulletinsClasse = {
  close_le: string | null;
  publiee_le: string | null;
  derniere: boolean;
  droits: { cloturer: boolean; conseil: boolean; matieres: string[] };
  reglages: ReglagesBulletins & { etablissement_id: string };
  journal: {
    action: "cloture" | "reouverture" | "publication" | "retrait";
    motif: string | null;
    cree_le: string;
    auteur: string | null;
  }[];
  eleves: BulletinEleve[];
};

export type ConseilEleve = {
  inscription_id: string;
  appreciation: string | null;
  distinction: "aucune" | Distinction | null;
  sanction: Sanction | null;
  decision: Decision | null;
  heures_absence: number | null;
};

export type BulletinPublie = { id: string; publie_le: string; contenu: ContenuBulletin };

const chemin = (classeId: string, trimestreId: string) =>
  `/classes/${encodeURIComponent(classeId)}/bulletins/${encodeURIComponent(trimestreId)}`;

const put = (url: string, corps: unknown) => appelApi<void>(url, { method: "PUT", body: JSON.stringify(corps) });

export async function fetchBulletins(classeId: string, trimestreId: string): Promise<BulletinsClasse> {
  return appelApi(chemin(classeId, trimestreId));
}

/** Texte vide : retour à l'appréciation automatique. */
export async function enregistrerAppreciation(
  classeId: string,
  trimestreId: string,
  matiereId: string,
  ligne: { inscription_id: string; texte: string },
): Promise<void> {
  await put(`${chemin(classeId, trimestreId)}/appreciations/${encodeURIComponent(matiereId)}`, { lignes: [ligne] });
}

/** Chaque ligne remplace toute la saisie du conseil pour l'élève. */
export async function enregistrerConseil(
  classeId: string,
  trimestreId: string,
  lignes: ConseilEleve[],
): Promise<void> {
  await put(`${chemin(classeId, trimestreId)}/conseil`, { lignes });
}

export async function cloturerPeriode(classeId: string, trimestreId: string): Promise<void> {
  await put(`${chemin(classeId, trimestreId)}/cloture`, { close: true });
}

export async function rouvrirPeriode(classeId: string, trimestreId: string, motif: string): Promise<void> {
  await put(`${chemin(classeId, trimestreId)}/cloture`, { close: false, motif });
}

export async function publierBulletins(classeId: string, trimestreId: string, publier: boolean): Promise<void> {
  await put(`${chemin(classeId, trimestreId)}/publication`, { publier });
}

export async function reglerBulletins(etablissementId: string, reglages: ReglagesBulletins): Promise<void> {
  await put(`/etablissements/${encodeURIComponent(etablissementId)}/reglages-bulletins`, reglages);
}

/** Bulletins publiés de l'élève connecté ou, avec `eleveId`, d'un enfant suivi. */
export async function fetchMesBulletins(eleveId?: string): Promise<BulletinPublie[]> {
  return appelApi(`/mes-bulletins${eleveId ? `?eleve_id=${encodeURIComponent(eleveId)}` : ""}`);
}
