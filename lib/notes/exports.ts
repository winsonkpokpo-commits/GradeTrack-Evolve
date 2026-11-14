import type { NoteDetail } from "@/lib/api/notes";

export type LigneExportNote = {
  note: NoteDetail;
  matiere: string;
  trimestre: string;
};

const entetes = [
  "Matière",
  "Période",
  "Note / 20",
  "Coefficient",
  "Type d’évaluation",
  "Date",
  "Commentaire",
];

function echapperChampCsv(valeur: string): string {
  const texteSecurise = /^[\t\r\n ]*[=+\-@]/.test(valeur)
    ? `'${valeur}`
    : valeur;
  return `"${texteSecurise.replace(/"/g, '""')}"`;
}

function formaterDate(date: string): string {
  const correspondance = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return correspondance
    ? `${correspondance[3]}/${correspondance[2]}/${correspondance[1]}`
    : date;
}

export function construireCsvNotes(lignes: LigneExportNote[]): string {
  const lignesCsv = lignes.map(({ note, matiere, trimestre }) => [
    matiere,
    trimestre,
    note.valeur.toLocaleString("fr-FR"),
    note.coefficient.toLocaleString("fr-FR"),
    note.typeEvaluation,
    formaterDate(note.dateEvaluation),
    note.commentaire ?? "",
  ]);

  return `\uFEFF${[entetes, ...lignesCsv]
    .map((ligne) => ligne.map(echapperChampCsv).join(";"))
    .join("\r\n")}`;
}
