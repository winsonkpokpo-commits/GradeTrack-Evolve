/**
 * Moyenne simple des notes d'une classe, pour la courbe mois par mois seulement.
 * Les moyennes officielles et les rangs viennent de l'API (moyennes_officielles, 0044).
 *
 * - Moyenne d'un élève dans une matière : moyenne des notes pondérée par leur coefficient.
 * - Moyenne générale d'un élève : moyennes de matières pondérées par le coefficient
 *   du référentiel de la classe (1 si la matière n'y figure pas).
 * - Moyenne de la classe : moyenne des moyennes des élèves notés.
 */

export const SEUIL_MOYENNE = 10;

type NoteSynthese = {
  eleve_id: string;
  matiere_id: string;
  trimestre_id: string | null;
  valeur: number;
  coefficient: number;
};

type EleveSynthese = { eleve_id: string; nom: string | null; prenom: string | null; email: string };

type MatiereReferentiel = { matiere_id: string; matiere_nom: string | null; coefficient: number };

export type SyntheseMatiere = {
  matiereId: string;
  nom: string;
  coefficient: number;
  moyenneClasse: number | null;
  min: number | null;
  max: number | null;
  nbEleves: number;
  nbSousMoyenne: number;
};

export type SyntheseEleve = {
  eleveId: string;
  nom: string;
  moyenneGenerale: number | null;
  nbNotes: number;
  matiereFaible: { nom: string; moyenne: number } | null;
};

export type SyntheseClasse = {
  moyenneClasse: number | null;
  nbNotes: number;
  matieres: SyntheseMatiere[];
  /** Élèves notés, de la moyenne la plus faible à la plus haute. */
  eleves: SyntheseEleve[];
  aAccompagner: SyntheseEleve[];
  sansNote: SyntheseEleve[];
};

function moyenne(valeurs: number[]): number | null {
  return valeurs.length ? valeurs.reduce((a, b) => a + b, 0) / valeurs.length : null;
}

function moyennePonderee(lignes: { valeur: number; coefficient: number }[]): number | null {
  const total = lignes.reduce((somme, l) => somme + l.coefficient, 0);
  if (total <= 0) return null;
  return lignes.reduce((somme, l) => somme + l.valeur * l.coefficient, 0) / total;
}

export function nomEleve(eleve: EleveSynthese): string {
  return [eleve.prenom, eleve.nom].filter(Boolean).join(" ") || eleve.email;
}

export function syntheseClasse({
  eleves,
  maquette,
  notes,
  matieresConnues = new Map(),
  trimestreId = "",
}: {
  eleves: EleveSynthese[];
  maquette: MatiereReferentiel[];
  notes: NoteSynthese[];
  /** Noms des matières hors référentiel (catalogue). */
  matieresConnues?: Map<string, string>;
  /** Vide : toute l'année. */
  trimestreId?: string;
}): SyntheseClasse {
  const inscrits = new Set(eleves.map((e) => e.eleve_id));
  const retenues = notes.filter(
    (n) => inscrits.has(n.eleve_id) && (!trimestreId || n.trimestre_id === trimestreId),
  );
  const referentiel = new Map(maquette.map((m) => [m.matiere_id, m]));
  const nomMatiere = (id: string) =>
    referentiel.get(id)?.matiere_nom ?? matieresConnues.get(id) ?? "Matière";
  const coefficient = (id: string) => referentiel.get(id)?.coefficient ?? 1;

  // Moyenne de chaque élève dans chaque matière.
  const parEleve = new Map<string, Map<string, number>>();
  const groupes = new Map<string, NoteSynthese[]>();
  for (const note of retenues) {
    const cle = `${note.eleve_id}|${note.matiere_id}`;
    groupes.set(cle, [...(groupes.get(cle) ?? []), note]);
  }
  for (const [cle, lignes] of groupes) {
    const [eleveId, matiereId] = cle.split("|");
    const valeur = moyennePonderee(lignes);
    if (valeur === null) continue;
    const moyennes = parEleve.get(eleveId) ?? new Map<string, number>();
    moyennes.set(matiereId, valeur);
    parEleve.set(eleveId, moyennes);
  }

  // Matières : celles du référentiel, puis celles qui ont des notes hors référentiel.
  const idsMatieres = [
    ...maquette.map((m) => m.matiere_id),
    ...[...new Set(retenues.map((n) => n.matiere_id))].filter((id) => !referentiel.has(id)),
  ];
  const matieres: SyntheseMatiere[] = idsMatieres.map((matiereId) => {
    const valeurs = [...parEleve.values()].flatMap((m) => (m.has(matiereId) ? [m.get(matiereId) as number] : []));
    return {
      matiereId,
      nom: nomMatiere(matiereId),
      coefficient: coefficient(matiereId),
      moyenneClasse: moyenne(valeurs),
      min: valeurs.length ? Math.min(...valeurs) : null,
      max: valeurs.length ? Math.max(...valeurs) : null,
      nbEleves: valeurs.length,
      nbSousMoyenne: valeurs.filter((v) => v < SEUIL_MOYENNE).length,
    };
  });

  const nbNotesParEleve = new Map<string, number>();
  for (const note of retenues) nbNotesParEleve.set(note.eleve_id, (nbNotesParEleve.get(note.eleve_id) ?? 0) + 1);

  const synthesesEleves: SyntheseEleve[] = eleves.map((eleve) => {
    const moyennes = parEleve.get(eleve.eleve_id);
    const lignes = moyennes
      ? [...moyennes].map(([matiereId, valeur]) => ({ valeur, coefficient: coefficient(matiereId), matiereId }))
      : [];
    const faible = lignes.reduce<(typeof lignes)[number] | null>(
      (pire, ligne) => (pire === null || ligne.valeur < pire.valeur ? ligne : pire),
      null,
    );
    return {
      eleveId: eleve.eleve_id,
      nom: nomEleve(eleve),
      moyenneGenerale: moyennePonderee(lignes),
      nbNotes: nbNotesParEleve.get(eleve.eleve_id) ?? 0,
      matiereFaible: faible ? { nom: nomMatiere(faible.matiereId), moyenne: faible.valeur } : null,
    };
  });

  const notes_ = synthesesEleves
    .filter((e) => e.moyenneGenerale !== null)
    .sort((a, b) => (a.moyenneGenerale as number) - (b.moyenneGenerale as number) || a.nom.localeCompare(b.nom, "fr"));

  return {
    moyenneClasse: moyenne(notes_.map((e) => e.moyenneGenerale as number)),
    nbNotes: retenues.length,
    matieres,
    eleves: notes_,
    aAccompagner: notes_.filter((e) => (e.moyenneGenerale as number) < SEUIL_MOYENNE),
    sansNote: synthesesEleves
      .filter((e) => e.moyenneGenerale === null)
      .sort((a, b) => a.nom.localeCompare(b.nom, "fr")),
  };
}
