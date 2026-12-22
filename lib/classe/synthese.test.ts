import { describe, expect, it } from "vitest";

import { syntheseClasse } from "@/lib/classe/synthese";

const ELEVES = [
  { eleve_id: "e1", nom: "Ahouansou", prenom: "Bio", email: "bio@exemple.bj" },
  { eleve_id: "e2", nom: "Dossou", prenom: "Céline", email: "celine@exemple.bj" },
  { eleve_id: "e3", nom: null, prenom: null, email: "sans.nom@exemple.bj" },
];
const MAQUETTE = [
  { matiere_id: "mat", matiere_nom: "Mathématiques", coefficient: 4 },
  { matiere_id: "pct", matiere_nom: "PCT", coefficient: 2 },
];

function note(eleve_id: string, matiere_id: string, valeur: number, coefficient = 1, trimestre_id: string | null = "t1") {
  return { eleve_id, matiere_id, valeur, coefficient, trimestre_id };
}

describe("syntheseClasse", () => {
  it("pondère les notes, puis les matières par le coefficient du référentiel", () => {
    const synthese = syntheseClasse({
      eleves: ELEVES,
      maquette: MAQUETTE,
      notes: [
        // e1 : maths (8×1 + 14×3)/4 = 12,5 ; PCT 6 ; générale (12,5×4 + 6×2)/6 = 10,33…
        note("e1", "mat", 8, 1),
        note("e1", "mat", 14, 3),
        note("e1", "pct", 6),
        // e2 : maths 7 ; PCT 9 ; générale (7×4 + 9×2)/6 = 7,67…
        note("e2", "mat", 7),
        note("e2", "pct", 9),
      ],
    });

    const [maths, pct] = synthese.matieres;
    expect(maths).toMatchObject({ nom: "Mathématiques", coefficient: 4, min: 7, max: 12.5, nbEleves: 2, nbSousMoyenne: 1 });
    expect(maths.moyenneClasse).toBeCloseTo(9.75);
    expect(pct).toMatchObject({ moyenneClasse: 7.5, nbSousMoyenne: 2 });

    expect(synthese.eleves.map((e) => e.nom)).toEqual(["Céline Dossou", "Bio Ahouansou"]);
    expect(synthese.eleves[1].moyenneGenerale).toBeCloseTo(10.333, 2);
    expect(synthese.eleves[1].matiereFaible).toEqual({ nom: "PCT", moyenne: 6 });
    expect(synthese.moyenneClasse).toBeCloseTo((10.333 + 7.667) / 2, 2);
    expect(synthese.aAccompagner.map((e) => e.eleveId)).toEqual(["e2"]);
    expect(synthese.sansNote.map((e) => e.nom)).toEqual(["sans.nom@exemple.bj"]);
    expect(synthese.nbNotes).toBe(5);
  });

  it("filtre par trimestre et ignore les notes d'élèves qui ne sont plus inscrits", () => {
    const synthese = syntheseClasse({
      eleves: ELEVES,
      maquette: MAQUETTE,
      notes: [note("e1", "mat", 15, 1, "t1"), note("e1", "mat", 5, 1, "t2"), note("parti", "mat", 2, 1, "t1")],
      trimestreId: "t1",
    });

    expect(synthese.nbNotes).toBe(1);
    expect(synthese.matieres[0]).toMatchObject({ moyenneClasse: 15, nbEleves: 1 });
    expect(synthese.matieres[1]).toMatchObject({ moyenneClasse: null, nbEleves: 0 });
    expect(synthese.sansNote).toHaveLength(2);
  });

  it("garde une matière notée hors référentiel, au coefficient 1", () => {
    const synthese = syntheseClasse({
      eleves: ELEVES,
      maquette: [],
      matieresConnues: new Map([["svt", "SVT"]]),
      notes: [note("e1", "svt", 12)],
    });

    expect(synthese.matieres).toEqual([
      expect.objectContaining({ nom: "SVT", coefficient: 1, moyenneClasse: 12 }),
    ]);
    expect(synthese.moyenneClasse).toBe(12);
  });

  it("n'a ni moyenne ni élève à accompagner sans note", () => {
    const synthese = syntheseClasse({ eleves: ELEVES, maquette: MAQUETTE, notes: [] });

    expect(synthese.moyenneClasse).toBeNull();
    expect(synthese.aAccompagner).toEqual([]);
    expect(synthese.sansNote).toHaveLength(3);
  });
});
