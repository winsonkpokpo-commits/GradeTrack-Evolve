import { describe, expect, it } from "vitest";

import { construireCsvNotes } from "@/lib/notes/exports";

describe("construireCsvNotes", () => {
  it("exporte toutes les colonnes, protège les champs et formate les dates", () => {
    const csv = construireCsvNotes([
      {
        matiere: "Maths",
        trimestre: "T1",
        note: {
          id: "n1",
          valeur: 14.5,
          coefficient: 2,
          typeEvaluation: "examen",
          dateEvaluation: "2025-01-10",
          commentaire: 'À revoir; sujet "fonctions"',
          matiereId: "m1",
          trimestreId: "t1",
        },
      },
    ]);

    expect(csv).toContain(
      '"Matière";"Période";"Note / 20";"Coefficient";"Type d’évaluation";"Date";"Commentaire"',
    );
    expect(csv).toContain(
      '"Maths";"T1";"14,5";"2";"examen";"10/01/2025";"À revoir; sujet ""fonctions"""',
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });

  it("laisse le commentaire vide quand il est absent", () => {
    const csv = construireCsvNotes([
      {
        matiere: "Physique",
        trimestre: "—",
        note: {
          id: "n2",
          valeur: 16,
          coefficient: 1,
          typeEvaluation: "contrôle",
          dateEvaluation: "2025-02-11",
          commentaire: null,
          matiereId: "m2",
          trimestreId: null,
        },
      },
    ]);

    expect(csv).toContain('"Physique";"—";"16";"1";"contrôle";"11/02/2025";""');
  });

  it("neutralise les cellules pouvant être interprétées comme des formules", () => {
    const csv = construireCsvNotes([
      {
        matiere: "=HYPERLINK(\"https://example.test\")",
        trimestre: "T1",
        note: {
          id: "n3",
          valeur: 12,
          coefficient: 1,
          typeEvaluation: "devoir",
          dateEvaluation: "2025-03-01",
          commentaire: "  =1+1",
          matiereId: "m3",
          trimestreId: "t1",
        },
      },
    ]);

    expect(csv).toContain(
      '"\'=HYPERLINK(""https://example.test"")";"T1"',
    );
    expect(csv).toContain('"01/03/2025";"\'  =1+1"');
  });
});
