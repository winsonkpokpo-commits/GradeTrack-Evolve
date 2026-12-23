import type { ClasseTableau } from "@/lib/api/tableau-bord";

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

function resumer(noms: string[]): string {
  const reste = noms.length - 3;
  return `${noms.slice(0, 3).join(", ")}${reste > 0 ? ` et ${pluriel(reste, "autre")}` : ""}`;
}

/** Ce qui manque dans une classe, du plus urgent au moins urgent. */
export function aCompleter(classe: ClasseTableau): string[] {
  const points: string[] = [];
  if (classe.demandes) points.push(`${pluriel(classe.demandes, "demande")} d’entrée à traiter`);
  if (classe.nb_professeurs === 0) points.push("Aucun professeur");
  else if (!classe.professeur_principal) points.push("Pas de professeur principal");
  if (classe.nb_matieres === 0) points.push("Aucune matière au référentiel");
  else if (classe.effectif > 0 && classe.matieres_sans_note.length > 0) {
    const noms = classe.matieres_sans_note;
    if (noms.length === classe.nb_matieres) points.push("Aucune note dans les matières du référentiel");
    else points.push(`Sans note : ${resumer(noms)}`);
  }
  // Une matière sans aucune note est déjà signalée au-dessus.
  const incompletes = classe.matieres_incompletes.filter((nom) => !classe.matieres_sans_note.includes(nom));
  if (incompletes.length > 0) points.push(`Moyenne incomplète : ${resumer(incompletes)}`);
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
