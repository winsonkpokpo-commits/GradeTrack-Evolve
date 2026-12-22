import { appelApi } from "@/lib/api/client";

export type Periode = { nom: string; date_debut: string; date_fin: string };

export type AnneeScolaire = {
  id: string;
  libelle: string;
  statut: "en_cours" | "close";
  nombre_classes: number;
  periodes: Periode[];
};

export type ElevePassage = {
  inscription_id: string;
  classe_id: string;
  nom: string | null;
  prenom: string | null;
  email: string;
};

export type Destination = { inscription_id: string; classe_id: string | null };

export type ResultatPassage = {
  classes_reconduites: number;
  eleves_inscrits: number;
  eleves_sans_classe: number;
};

const base = (etablissementId: string) => `/etablissements/${encodeURIComponent(etablissementId)}/annees`;

export const fetchAnnees = (etablissementId: string): Promise<AnneeScolaire[]> =>
  appelApi(base(etablissementId));

export const ouvrirAnnee = (
  etablissementId: string,
  payload: { libelle: string; periodes: Periode[] },
): Promise<{ classes_rattachees: number }> =>
  appelApi(base(etablissementId), { method: "POST", body: JSON.stringify(payload) });

export const modifierPeriodes = (
  etablissementId: string,
  anneeId: string,
  periodes: Periode[],
): Promise<void> =>
  appelApi(`${base(etablissementId)}/${encodeURIComponent(anneeId)}/periodes`, {
    method: "PUT",
    body: JSON.stringify({ periodes }),
  });

export const fetchElevesPassage = (etablissementId: string): Promise<ElevePassage[]> =>
  appelApi(`${base(etablissementId)}/passage`);

export const passerAnnee = (
  etablissementId: string,
  payload: { libelle: string; periodes: Periode[]; destinations: Destination[] },
): Promise<ResultatPassage> =>
  appelApi(`${base(etablissementId)}/passage`, { method: "POST", body: JSON.stringify(payload) });
