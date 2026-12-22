import { describe, expect, it } from "vitest";

import type { NoteEnfant } from "@/lib/api/suivi";
import { resumeSuivi } from "@/lib/suivi/resume";

function note(id: string, matiereId: string, valeur: number, date: string, coefficient = 1): NoteEnfant {
  return {
    id,
    eleveId: "e1",
    matiereId,
    trimestreId: null,
    valeur,
    coefficient,
    dateEvaluation: date,
    typeEvaluation: "devoir",
    commentaire: null,
    matiereNom: matiereId === "mat" ? "Mathématiques" : null,
    trimestreNom: null,
  };
}

describe("resumeSuivi", () => {
  it("pondère, classe les matières de la plus faible et mesure la tendance", () => {
    const resume = resumeSuivi([
      note("4", "pct", 14, "2026-11-20"),
      note("1", "mat", 8, "2026-10-01", 2),
      note("2", "mat", 11, "2026-10-15"),
      note("3", "pct", 12, "2026-11-02"),
    ]);

    // (8×2 + 11 + 12 + 14) / 5
    expect(resume.moyenneGenerale).toBeCloseTo(10.6);
    // Seconde moitié 13, première (8×2 + 11) / 3 = 9
    expect(resume.tendance).toBeCloseTo(4);
    expect(resume.derniere?.id).toBe("4");
    expect(resume.matieres.map((m) => [m.nom, m.nbNotes, m.derniere.id])).toEqual([
      ["Mathématiques", 2, "2"],
      ["Matière", 2, "4"],
    ]);
    expect(resume.matieres[0].moyenne).toBe(9);
  });

  it("ne donne pas de tendance avec moins de quatre notes, ni de moyenne sans note", () => {
    expect(resumeSuivi([note("1", "mat", 12, "2026-10-01")]).tendance).toBeNull();
    expect(resumeSuivi([])).toEqual({ moyenneGenerale: null, tendance: null, derniere: null, matieres: [] });
  });
});
