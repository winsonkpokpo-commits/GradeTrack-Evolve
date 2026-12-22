import { appelApi } from "@/lib/api/client";

export type EnfantSuivi = {
  eleveId: string;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  classeId: string | null;
  lien: string | null;
  consentiLe: string | null;
};

export type NoteEnfant = {
  id: string;
  eleveId: string;
  matiereId: string;
  trimestreId: string | null;
  valeur: number;
  coefficient: number;
  dateEvaluation: string;
  typeEvaluation: string;
  commentaire: string | null;
  /** Noms lus via 0035 ; null si inconnus. */
  matiereNom: string | null;
  trimestreNom: string | null;
};

export type DemandeParent = {
  utilisateurId: string;
  nom: string;
  prenom: string;
  email: string;
  lien: string;
};

export type ResultatReclamationParent = {
  nombreInvitations: number;
  compteConverti: boolean;
};

type EnfantApi = {
  eleve_id: string;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  classe_id: string | null;
  lien: string | null;
  consenti_le: string | null;
};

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
  matiere_nom?: string | null;
  trimestre_nom?: string | null;
};

export async function fetchEnfantsSuivis(): Promise<EnfantSuivi[]> {
  const lignes = await appelApi<EnfantApi[]>("/suivi/enfants");
  return lignes.map((ligne) => ({
    eleveId: ligne.eleve_id,
    nom: ligne.nom,
    prenom: ligne.prenom,
    email: ligne.email,
    classeId: ligne.classe_id,
    lien: ligne.lien,
    consentiLe: ligne.consenti_le,
  }));
}

export async function fetchNotesEnfant(eleveId: string): Promise<NoteEnfant[]> {
  const lignes = await appelApi<NoteApi[]>(
    `/suivi/enfants/${encodeURIComponent(eleveId)}/notes`,
  );
  return lignes.map((ligne) => ({
    id: ligne.id,
    eleveId: ligne.eleve_id,
    matiereId: ligne.matiere_id,
    trimestreId: ligne.trimestre_id,
    valeur: Number(ligne.valeur),
    coefficient: Number(ligne.coefficient),
    dateEvaluation: ligne.date_evaluation,
    typeEvaluation: ligne.type_evaluation,
    commentaire: ligne.commentaire,
    matiereNom: ligne.matiere_nom ?? null,
    trimestreNom: ligne.trimestre_nom ?? null,
  }));
}

export async function fetchDemandesParent(): Promise<DemandeParent[]> {
  const lignes = await appelApi<
    {
      utilisateur_parent_id: string;
      nom: string;
      prenom: string;
      email: string;
      lien: string;
    }[]
  >("/famille/demandes");
  return lignes.map((ligne) => ({
    utilisateurId: ligne.utilisateur_parent_id,
    nom: ligne.nom,
    prenom: ligne.prenom,
    email: ligne.email,
    lien: ligne.lien,
  }));
}

export async function demanderLienParent(
  parentEmail: string,
  lien: string,
): Promise<void> {
  await appelApi<{ message: string }>("/famille/demandes", {
    method: "POST",
    body: JSON.stringify({ parent_email: parentEmail, lien }),
  });
}

export async function accepterDemandeParent(
  parentUtilisateurId: string,
): Promise<void> {
  await appelApi<{ message: string }>(
    `/famille/demandes/${encodeURIComponent(parentUtilisateurId)}/accepter`,
    { method: "POST" },
  );
}

export async function fetchNombreInvitationsParent(): Promise<number> {
  const resultat = await appelApi<{ nombre: number }>("/famille/invitations-parent");
  return resultat.nombre;
}

export async function reclamerInvitationsParent(): Promise<ResultatReclamationParent> {
  const resultat = await appelApi<{
    nombre_invitations: number;
    compte_converti: boolean;
  }>("/famille/invitations-parent/reclamer", { method: "POST" });
  return {
    nombreInvitations: resultat.nombre_invitations,
    compteConverti: resultat.compte_converti,
  };
}

export type ParentLie = {
  utilisateurId: string;
  nom: string;
  prenom: string;
  email: string;
  lien: string | null;
  statut: "en_attente" | "actif";
  consentiLe: string | null;
};

export async function fetchParentsLies(): Promise<ParentLie[]> {
  const lignes = await appelApi<
    {
      utilisateur_parent_id: string;
      nom: string;
      prenom: string;
      email: string;
      lien: string | null;
      statut: "en_attente" | "actif";
      consenti_le: string | null;
    }[]
  >("/famille/parents");
  return lignes.map((ligne) => ({
    utilisateurId: ligne.utilisateur_parent_id,
    nom: ligne.nom,
    prenom: ligne.prenom,
    email: ligne.email,
    lien: ligne.lien,
    statut: ligne.statut,
    consentiLe: ligne.consenti_le,
  }));
}

/** Retire l'accès d'un parent actif, ou refuse une demande en attente. */
export async function revoquerParent(parentUtilisateurId: string): Promise<void> {
  await appelApi<{ message: string }>(
    `/famille/parents/${encodeURIComponent(parentUtilisateurId)}/revoquer`,
    { method: "POST" },
  );
}
