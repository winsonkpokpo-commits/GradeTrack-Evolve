import { syntheseClasse } from "@/lib/classe/synthese";

type Entree = Parameters<typeof syntheseClasse>[0];
type NoteDatee = Entree["notes"][number] & { date_evaluation: string };

export type PointEvolution = {
  /** « 2026-10 » */
  mois: string;
  classe: number | null;
  eleve: number | null;
  nbNotes: number;
};

function moisSuivant(mois: string): string {
  const [a, m] = mois.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Tendance de la classe : moyenne des notes de chaque mois, sans lien avec les
 * moyennes officielles (0044), qui se calculent par période. Les mois sans note restent dans la liste, sans valeur, pour
 * que l'axe du temps soit exact.
 */
export function evolutionClasse({
  eleves,
  maquette,
  notes,
  matiereId = "",
  eleveId = "",
}: {
  eleves: Entree["eleves"];
  maquette: Entree["maquette"];
  notes: NoteDatee[];
  matiereId?: string;
  eleveId?: string;
}): PointEvolution[] {
  const inscrits = new Set(eleves.map((e) => e.eleve_id));
  const parMois = new Map<string, NoteDatee[]>();
  for (const note of notes) {
    if (!inscrits.has(note.eleve_id) || (matiereId && note.matiere_id !== matiereId)) continue;
    const mois = note.date_evaluation.slice(0, 7);
    parMois.set(mois, [...(parMois.get(mois) ?? []), note]);
  }
  const mois = [...parMois.keys()].sort();
  const points: PointEvolution[] = [];
  if (mois.length === 0) return points;
  // 24 mois au plus : une date saisie par erreur ne doit pas étirer l'axe sans fin.
  for (let m = mois[0]; m <= mois[mois.length - 1] && points.length < 24; m = moisSuivant(m)) {
    const synthese = syntheseClasse({ eleves, maquette, notes: parMois.get(m) ?? [] });
    points.push({
      mois: m,
      classe: synthese.moyenneClasse,
      eleve: synthese.eleves.find((e) => e.eleveId === eleveId)?.moyenneGenerale ?? null,
      nbNotes: synthese.nbNotes,
    });
  }
  return points;
}

const BORNES = [0, 5, 8, 10, 12, 14, 16, 20];

/** Nombre d'élèves par tranche de moyenne ; chaque borne basse est incluse, 20 aussi. */
export function repartitionMoyennes(eleves: { moyenneGenerale: number | null }[]): { de: number; a: number; nombre: number }[] {
  return BORNES.slice(0, -1).map((de, i) => {
    const a = BORNES[i + 1];
    return {
      de,
      a,
      nombre: eleves.filter(
        ({ moyenneGenerale: m }) => m !== null && m >= de && (m < a || (a === 20 && m <= 20)),
      ).length,
    };
  });
}
