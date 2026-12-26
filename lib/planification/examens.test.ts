import { describe, expect, it } from "vitest";

import { calendrierExamen, couleurDecompte, joursAvant } from "@/lib/planification/examens";

const EXAMEN = { id: "e1", titre: "Examen blanc", date_examen: "2027-01-15", matiere_nom: null };

describe("examens", () => {
  it("compte les jours au calendrier, même au changement d'année", () => {
    expect(joursAvant("2027-01-15", "2026-12-26")).toBe(20);
    expect(joursAvant("2026-12-26", "2026-12-26")).toBe(0);
    expect(joursAvant("2026-12-25", "2026-12-26")).toBe(-1);
  });

  it("change de couleur à chaque rappel", () => {
    expect(new Set([8, 7, 3, 1].map(couleurDecompte)).size).toBe(4);
    expect(couleurDecompte(0)).toBe(couleurDecompte(1));
  });

  it("écrit un fichier de calendrier avec trois alertes", () => {
    const fichier = calendrierExamen(EXAMEN, `Examen; blanc, ${"é".repeat(60)}`, Date.UTC(2026, 11, 26, 10));
    expect(fichier).toContain("DTSTART;VALUE=DATE:20270115\r\nDTEND;VALUE=DATE:20270116\r\n");
    expect(fichier).toContain("DTSTAMP:20261226T100000Z");
    expect(fichier.match(/TRIGGER:.+/g)).toHaveLength(3);
    expect(fichier).toContain("SUMMARY:Examen\\; blanc\\, é");
    for (const ligne of fichier.split("\r\n")) expect(new TextEncoder().encode(ligne).length).toBeLessThanOrEqual(75);
  });
});
