import type { AbsenceFamille, SeanceAppel } from "@/lib/api/appel";

/** Date et heure de l'appareil : « 2027-01-11 » et « 08:05 ». */
export function maintenant(date = new Date()): { jour: string; heure: string } {
  const deux = (n: number) => String(n).padStart(2, "0");
  return {
    jour: `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`,
    heure: `${deux(date.getHours())}:${deux(date.getMinutes())}`,
  };
}

export const cleSeance = (s: Pick<SeanceAppel, "matiere_id" | "heure_debut">) => `${s.heure_debut}-${s.matiere_id}`;

/** Séance à ouvrir d'office : celle en cours, sinon la dernière commencée sans appel. */
export function seanceAOuvrir(seances: SeanceAppel[], heure: string): SeanceAppel | null {
  const miennes = seances.filter((s) => s.modifiable && s.heure_debut <= heure);
  return (
    miennes.find((s) => heure < s.heure_fin) ?? miennes.filter((s) => s.appel_id === null).at(-1) ?? null
  );
}

/** « 1 absent, 2 retards » ou « tous présents ». */
export function resumeAppel(absences: { statut: string }[]): string {
  const absents = absences.filter((a) => a.statut === "absent").length;
  const retards = absences.length - absents;
  const points = [
    absents ? `${absents} absent${absents > 1 ? "s" : ""}` : "",
    retards ? `${retards} retard${retards > 1 ? "s" : ""}` : "",
  ].filter(Boolean);
  return points.join(", ") || "tous présents";
}

/** Heures manquées, sans les retards. */
export function heuresManquees(absences: AbsenceFamille[]): number {
  const minutes = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  return (
    absences
      .filter((a) => a.statut === "absent")
      .reduce((total, a) => total + minutes(a.heure_fin) - minutes(a.heure_debut), 0) / 60
  );
}

export function jourLong(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}
