import { describe, expect, it } from "vitest";

import { detecterConflitsHoraires } from "@/lib/planification/conflits";

describe("detecterConflitsHoraires", () => {
  it("signale les chevauchements entre créneaux personnels, séances et cours officiels", () => {
    const officiels = [
      {
        id: "edt-1",
        etablissement_id: "etab-1",
        etablissement_nom: "Lycée A",
        classe_id: "c1",
        classe_nom: "1ère S",
        matiere_id: "m1",
        matiere_nom: "Mathématiques",
        jour_semaine: 1, // Lundi
        heure_debut: "08:00:00",
        heure_fin: "10:00:00",
        salle: "B12",
      },
    ];

    const dispos = [
      {
        id: "d1",
        eleve_id: "e1",
        type_recurrence: "hebdomadaire" as const,
        jour_semaine: 1,
        date_disponible: null,
        heure_debut: "09:00:00",
        heure_fin: "11:00:00",
      },
      {
        id: "d2",
        eleve_id: "e1",
        type_recurrence: "hebdomadaire" as const,
        jour_semaine: 2,
        date_disponible: null,
        heure_debut: "08:00:00",
        heure_fin: "10:00:00",
      },
    ];

    const seances = [
      {
        id: "s1",
        plan_etude_id: "p1",
        titre: "Révisions Physique",
        objectif: null,
        date_session: "2026-12-14", // Lundi
        heure_debut: "08:30:00",
        heure_fin: "09:30:00",
        statut: "prevue" as const,
      },
    ];

    const conflits = detecterConflitsHoraires(officiels, dispos, seances);
    expect(conflits).toHaveLength(2);
    expect(conflits[0].officielLabel).toContain("Mathématiques");
    expect(conflits[1].sourceLabel).toContain("Révisions Physique");
  });
});
