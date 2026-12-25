import type { ClasseTableau } from "@/lib/api/tableau-bord";
import { enFrancais, type Traducteur } from "@/lib/langue/traduire";

const pluriel = (t: Traducteur, n: number, mot: string) => `${n} ${t(n > 1 ? `${mot}s` : mot)}`;

function resumer(noms: string[], t: Traducteur): string {
  const reste = noms.length - 3;
  const premiers = noms.slice(0, 3).map((nom) => t(nom)).join(", ");
  return reste > 0 ? t("{0} et {1}", premiers, pluriel(t, reste, "autre")) : premiers;
}

/** Ce qui manque dans une classe, du plus urgent au moins urgent. */
export function aCompleter(classe: ClasseTableau, t: Traducteur = enFrancais): string[] {
  const points: string[] = [];
  if (classe.demandes) points.push(t("{0} d’entrée à traiter", pluriel(t, classe.demandes, "demande")));
  if (classe.nb_professeurs === 0) points.push(t("Aucun professeur"));
  else if (!classe.professeur_principal) points.push(t("Pas de professeur principal"));
  if (classe.nb_matieres === 0) points.push(t("Aucune matière au référentiel"));
  else if (classe.effectif > 0 && classe.matieres_sans_note.length > 0) {
    const noms = classe.matieres_sans_note;
    if (noms.length === classe.nb_matieres) points.push(t("Aucune note dans les matières du référentiel"));
    else points.push(t("Sans note : {0}", resumer(noms, t)));
  }
  // Une matière sans aucune note est déjà signalée au-dessus.
  const incompletes = classe.matieres_incompletes.filter((nom) => !classe.matieres_sans_note.includes(nom));
  if (incompletes.length > 0) points.push(t("Moyenne incomplète : {0}", resumer(incompletes, t)));
  return points;
}

/** Chiffres de l'école ; la moyenne compte chaque élève noté une fois. */
export function totauxEcole(classes: ClasseTableau[]) {
  const somme = (lire: (c: ClasseTableau) => number) => classes.reduce((t, c) => t + lire(c), 0);
  const notes = somme((c) => c.eleves_notes);
  return {
    effectif: somme((c) => c.effectif),
    aRejoindre: somme((c) => c.a_rejoindre),
    elevesNotes: notes,
    sousMoyenne: somme((c) => c.sous_moyenne),
    moyenne: notes > 0 ? somme((c) => (c.moyenne ?? 0) * c.eleves_notes) / notes : null,
    aCompleter: classes.filter((c) => aCompleter(c).length > 0).length,
  };
}
