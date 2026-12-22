import { appelApi } from "@/lib/api/client";

export type ApercuClasse = {
  etablissement_nom: string;
  ville: string;
  classe_nom: string;
  niveau: string;
  annee_scolaire: string | null;
};

export type MaDemande = {
  id: string;
  etablissement_nom: string;
  classe_nom: string;
  statut: "en_attente" | "refusee";
  created_at: string;
};

export type DemandeAValider = {
  id: string;
  nom: string | null;
  prenom: string | null;
  email: string;
  created_at: string;
  /** null : aucune liste importée pour la classe. */
  sur_liste?: boolean | null;
};

export type CodeClasse = { code: string | null; peut_valider: boolean };

export type ProfesseurClasse = {
  professeur_id: string;
  nom: string | null;
  prenom: string | null;
  specialite: string | null;
  est_principal: boolean;
};

const classe = (id: string) => `/classes/${encodeURIComponent(id)}`;
const demande = (id: string) => `/classes/demandes/${encodeURIComponent(id)}`;

/** « ABCD2345 » → « ABCD-2345 », plus facile à lire et à dicter. */
export function formaterCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export const apercuCode = (code: string): Promise<ApercuClasse> =>
  appelApi("/classes/code/apercu", { method: "POST", body: JSON.stringify({ code }) });

export const demanderEntree = (code: string): Promise<{ id: string }> =>
  appelApi("/classes/demandes", { method: "POST", body: JSON.stringify({ code }) });

export const fetchMesDemandes = (): Promise<MaDemande[]> => appelApi("/classes/demandes");

export const annulerDemande = (id: string): Promise<void> =>
  appelApi(`${demande(id)}/annuler`, { method: "POST" });

export const deciderDemande = (id: string, accepter: boolean): Promise<void> =>
  appelApi(`${demande(id)}/decision`, { method: "POST", body: JSON.stringify({ accepter }) });

export const fetchDemandesClasse = (classeId: string): Promise<DemandeAValider[]> =>
  appelApi(`${classe(classeId)}/demandes`);

export const fetchCodeClasse = (classeId: string): Promise<CodeClasse> =>
  appelApi(`${classe(classeId)}/code`);

export const renouvelerCode = (classeId: string): Promise<CodeClasse> =>
  appelApi(`${classe(classeId)}/code`, { method: "POST" });

export const fermerCode = (classeId: string): Promise<void> =>
  appelApi(`${classe(classeId)}/code`, { method: "DELETE" });

export const fetchProfesseursClasse = (classeId: string): Promise<ProfesseurClasse[]> =>
  appelApi(`${classe(classeId)}/professeurs`);

export const designerPrincipal = (classeId: string, professeurId: string | null): Promise<void> =>
  appelApi(`${classe(classeId)}/professeur-principal`, {
    method: "PUT",
    body: JSON.stringify({ professeur_id: professeurId }),
  });
