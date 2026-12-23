import { appelApi } from "@/lib/api/client";

/** Des nombres seulement : ni note, ni message, ni nom de personne. */
export type Supervision = {
  comptes: { eleves: number; parents: number; professeurs: number; directions: number };
  ecoles: { id: string; nom: string; ville: string | null; classes: number; professeurs: number; eleves: number }[];
  /** 8 semaines, de la plus ancienne à celle en cours. */
  semaines: { debut: string; comptes: number }[];
  /** 14 jours, jusqu'à aujourd'hui. */
  ia: { jour: string; demandes: number }[];
  demandes: { ecole: string; ville: string | null; nb: number; depuis: string }[];
};

export const fetchSupervision = () => appelApi<Supervision>("/supervision");
