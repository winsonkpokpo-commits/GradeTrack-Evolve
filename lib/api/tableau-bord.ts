import { appelApi } from "@/lib/api/client";

export type ClasseTableau = {
  classe_id: string;
  nom: string;
  niveau: string | null;
  serie: string | null;
  effectif: number;
  /** Élèves de la liste qui n'ont pas encore rejoint GradeTrack. */
  a_rejoindre: number;
  /** null : le compte ne voit pas les demandes d'entrée. */
  demandes: number | null;
  professeur_principal: string | null;
  nb_professeurs: number;
  nb_matieres: number;
  matieres_sans_note: string[];
  nb_notes: number;
  eleves_notes: number;
  sous_moyenne: number;
  moyenne: number | null;
  /** Élèves dont la moyenne n'est pas définitive. */
  provisoires: number;
  /** Matières sans moyenne officielle ; pour l'année, dans les périodes terminées. */
  matieres_incompletes: string[];
};

export type TableauBord = {
  annee: string | null;
  periodes: { rang: number; nom: string }[];
  classes: ClasseTableau[];
};

/** `periode` nul : toute l'année. */
export async function fetchTableauBord(
  etablissementId: string,
  periode: number | null,
): Promise<TableauBord> {
  return appelApi(
    `/etablissements/${encodeURIComponent(etablissementId)}/tableau-de-bord${periode ? `?periode=${periode}` : ""}`,
  );
}
