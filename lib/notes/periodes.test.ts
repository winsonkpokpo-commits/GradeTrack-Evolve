import { describe, expect, it } from "vitest";

import type { TrimestreOption } from "@/lib/api/notes";
import { jourIso, moyenneAnnee, notesDeLaPeriode, periodeDe, periodesOffice } from "@/lib/notes/periodes";

const periode = (calendrier: "trimestre" | "semestre", rang: number, dateDebut: string): TrimestreOption => ({
  id: `${calendrier[0]}${rang}`, nom: `${rang}`, dateDebut, dateFin: null, calendrier, rang,
});
const TRIMESTRES = [periode("trimestre", 1, "2026-09-15"), periode("trimestre", 2, "2027-01-04"), periode("trimestre", 3, "2027-04-01")];
const SEMESTRES = [periode("semestre", 1, "2026-09-15"), periode("semestre", 2, "2027-02-01")];
const note = (valeur: number, trimestreId: string | null, dateEvaluation = "2026-10-10", coefficient = 1) => ({
  valeur, trimestreId, dateEvaluation, coefficient,
});

describe("périodes de l'élève sans école", () => {
  it("donne le même poids à chaque trimestre, quel que soit le nombre de notes", () => {
    const notes = [note(10, "t1"), note(10, "t1"), note(10, "t1"), note(16, "t2"), note(13, "t3")];
    expect(moyenneAnnee(notes, TRIMESTRES)).toBe(13);
  });

  it("compte deux fois le second semestre", () => {
    expect(moyenneAnnee([note(9, "s1"), note(15, "s2")], SEMESTRES)).toBe(13);
  });

  it("ne compte que les périodes déjà notées", () => {
    expect(moyenneAnnee([note(14, "s2")], SEMESTRES)).toBe(14);
    expect(moyenneAnnee([note(12, "t1"), note(14, "t2")], TRIMESTRES)).toBe(13);
  });

  it("garde la moyenne de toutes les notes sans trimestres ni semestres, ou sans note cette année", () => {
    const notes = [note(10, "x", "2025-10-10", 1), note(16, "x", "2025-11-10", 2)];
    expect(moyenneAnnee(notes, [])).toBe(14);
    expect(moyenneAnnee(notes, TRIMESTRES)).toBe(14);
    expect(moyenneAnnee([], TRIMESTRES)).toBeNull();
  });

  it("classe par sa date une note sans période ou dans une période personnelle", () => {
    expect(periodeDe(note(10, null, "2026-08-20"), TRIMESTRES)?.id).toBe("t1");
    expect(periodeDe(note(10, null, "2026-12-28"), TRIMESTRES)?.id).toBe("t1");
    expect(periodeDe(note(10, "perso", "2027-02-01"), SEMESTRES)?.id).toBe("s2");
    expect(periodeDe(note(10, null, "2026-07-31"), TRIMESTRES)).toBeNull();
    expect(notesDeLaPeriode([note(10, null), note(11, "t1"), note(12, "perso")], "t1", TRIMESTRES)).toHaveLength(2);
  });

  it("ne retient que les périodes d'office, dans l'ordre", () => {
    const perso: TrimestreOption = { id: "p", nom: "Session", dateDebut: null, dateFin: null };
    expect(periodesOffice([TRIMESTRES[1], perso, TRIMESTRES[0]]).map((p) => p.id)).toEqual(["t1", "t2"]);
  });

  it("écrit le jour comme les notes", () => {
    expect(jourIso(new Date(2026, 0, 5))).toBe("2026-01-05");
  });
});
