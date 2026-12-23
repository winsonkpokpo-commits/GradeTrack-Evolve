import { appelApi } from "@/lib/api/client";

export type LigneListe = {
  id: string;
  nom: string;
  prenom: string;
  date_naissance: string | null;
  inscription_id: string | null;
  statut: "a_rejoindre" | "inscrit" | "parti";
};

export type EleveImport = { nom: string; prenom: string; date_naissance: string | null; matricule: string | null };

const base = (classeId: string) => `/classes/${encodeURIComponent(classeId)}/liste`;

export const fetchListeClasse = (
  classeId: string,
): Promise<{ peut_gerer: boolean; lignes: LigneListe[] }> => appelApi(base(classeId));

export const importerListe = (
  classeId: string,
  eleves: EleveImport[],
): Promise<{ ajoutes: number; doublons: number; rattaches: number }> =>
  appelApi(base(classeId), { method: "POST", body: JSON.stringify({ eleves }) });

export const rattacherLigne = (
  classeId: string,
  ligneId: string,
  inscriptionId: string | null,
): Promise<void> =>
  appelApi(`${base(classeId)}/${encodeURIComponent(ligneId)}/inscription`, {
    method: "PUT",
    body: JSON.stringify({ inscription_id: inscriptionId }),
  });

export const supprimerLigne = (classeId: string, ligneId: string): Promise<void> =>
  appelApi(`${base(classeId)}/${encodeURIComponent(ligneId)}`, { method: "DELETE" });
