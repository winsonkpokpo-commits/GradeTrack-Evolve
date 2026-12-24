import type { EmploiDuTempsEleveCreneau } from "@/lib/api/ecole";
import type { Disponibilite, Seance } from "@/lib/api/planification";
import { enFrancais, type Traducteur } from "@/lib/langue/traduire";

export type ConflitHoraire = {
  id: string;
  sourceLabel: string;
  officielLabel: string;
  etablissementNom: string;
};

function chevauchement(
  debutA: string,
  finA: string,
  debutB: string,
  finB: string,
): boolean {
  const a1 = debutA.slice(0, 5);
  const a2 = finA.slice(0, 5);
  const b1 = debutB.slice(0, 5);
  const b2 = finB.slice(0, 5);
  return a1 < b2 && b1 < a2;
}

/** Convertit une date YYYY-MM-DD en jour ISO 1 (Lundi) .. 7 (Dimanche). */
export function jourSemaineIso(dateIso: string): number {
  const jsDay = new Date(`${dateIso}T12:00:00`).getDay();
  return jsDay === 0 ? 7 : jsDay;
}

const JOURS_COURTS = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
];

/**
 * Détecte explicitement tout chevauchement entre les disponibilités / séances
 * personnelles et les emplois du temps officiels de tous les établissements liés.
 */
export function detecterConflitsHoraires(
  officiels: EmploiDuTempsEleveCreneau[],
  disponibilites: Disponibilite[],
  seances: Seance[],
  t: Traducteur = enFrancais,
): ConflitHoraire[] {
  if (officiels.length === 0) return [];
  const conflits: ConflitHoraire[] = [];

  for (const off of officiels) {
    const jourNom = t(JOURS_COURTS[off.jour_semaine - 1] ?? `Jour ${off.jour_semaine}`);
    const offLabel = `${t(off.matiere_nom ?? "Cours")} (${jourNom} ${off.heure_debut.slice(0, 5)}–${off.heure_fin.slice(0, 5)})`;

    for (const dispo of disponibilites) {
      const jourDispo =
        dispo.type_recurrence === "hebdomadaire"
          ? dispo.jour_semaine
          : dispo.date_disponible
            ? jourSemaineIso(dispo.date_disponible)
            : null;
      if (
        jourDispo === off.jour_semaine &&
        chevauchement(
          dispo.heure_debut,
          dispo.heure_fin,
          off.heure_debut,
          off.heure_fin,
        )
      ) {
        conflits.push({
          id: `dispo-${dispo.id}-${off.id}`,
          sourceLabel: t("Disponibilité {0} {1}–{2}", jourNom, dispo.heure_debut.slice(0, 5), dispo.heure_fin.slice(0, 5)),
          officielLabel: offLabel,
          etablissementNom: `${off.etablissement_nom} (${off.classe_nom})`,
        });
      }
    }

    for (const seance of seances) {
      if (seance.statut !== "prevue") continue;
      const jourSeance = jourSemaineIso(seance.date_session);
      if (
        jourSeance === off.jour_semaine &&
        chevauchement(
          seance.heure_debut,
          seance.heure_fin,
          off.heure_debut,
          off.heure_fin,
        )
      ) {
        conflits.push({
          id: `seance-${seance.id}-${off.id}`,
          sourceLabel: t("Séance « {0} » ({1} {2}–{3})", seance.titre, seance.date_session, seance.heure_debut.slice(0, 5), seance.heure_fin.slice(0, 5)),
          officielLabel: offLabel,
          etablissementNom: `${off.etablissement_nom} (${off.classe_nom})`,
        });
      }
    }
  }

  return conflits;
}
