import type { Examen } from "@/lib/api/examens";
import { maintenant } from "@/lib/classe/appel";

const JOUR = 86_400_000;

/** Jours entiers entre aujourd'hui et cette date, au calendrier de l'élève. */
export const joursAvant = (iso: string, aujourdhui = maintenant().jour): number =>
  Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / JOUR);

/** La couleur se réchauffe aux trois rappels : 7 jours, 3 jours, demain. */
export function couleurDecompte(jours: number): string {
  if (jours <= 1) return "bg-terre-fonce text-white";
  if (jours <= 3) return "bg-terre text-indigo-900";
  if (jours <= 7) return "bg-sable text-indigo-900";
  return "bg-indigo-900 text-white";
}

const echapper = (texte: string) => texte.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");

/** Une ligne de calendrier tient en 75 octets : la suite passe à la ligne, après une espace. */
function plier(ligne: string): string {
  const octets = new TextEncoder();
  let sortie = "";
  let taille = 0;
  for (const signe of ligne) {
    const poids = octets.encode(signe).length;
    if (taille + poids > 73) {
      sortie += "\r\n ";
      taille = 1;
    }
    sortie += signe;
    taille += poids;
  }
  return sortie;
}

/**
 * Fichier que le calendrier du téléphone sait ouvrir : l'examen, toute la journée, et trois
 * alertes à 17 h : 7 jours avant, 3 jours avant et la veille.
 */
export function calendrierExamen(examen: Examen, titre: string, maintenantMs = Date.now()): string {
  const compact = (iso: string) => iso.replaceAll("-", "");
  const lendemain = new Date(Date.parse(`${examen.date_examen}T00:00:00Z`) + JOUR).toISOString().slice(0, 10);
  const alertes = ["-P6DT7H", "-P2DT7H", "-PT7H"].flatMap((delai) => [
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${echapper(titre)}`,
    `TRIGGER:${delai}`,
    "END:VALARM",
  ]);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GradeTrack//Examens//FR",
    "BEGIN:VEVENT",
    `UID:${examen.id}@gradetrack`,
    `DTSTAMP:${new Date(maintenantMs).toISOString().replace(/[-:]|\.\d+/g, "")}`,
    `DTSTART;VALUE=DATE:${compact(examen.date_examen)}`,
    `DTEND;VALUE=DATE:${compact(lendemain)}`,
    `SUMMARY:${echapper(titre)}`,
    ...alertes,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(plier)
    .join("\r\n");
}
