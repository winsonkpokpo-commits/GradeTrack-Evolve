import { describe, expect, it } from "vitest";

import type { ContenuBulletin, LigneBulletin } from "@/lib/api/bulletins";
import { appreciationAuto, evolution, proposerConseil, proposerMatiere } from "@/lib/classe/appreciations";

const ligne = (plus: Partial<LigneBulletin>): LigneBulletin => ({
  matiere_id: "m1", nom: "Maths", coefficient: 4, interrogations: 12, devoirs: [12, 12], composition: 12, moyenne: 12,
  rang: 1, ex_aequo: false, etat: "complete", min: 5, max: 15, moyenne_classe: 11, professeur: null,
  appreciation: null, appreciation_saisie: null, ...plus,
});
const proposer = (plus: Partial<LigneBulletin>, precedente?: number | null, cle = "i1") =>
  proposerMatiere(ligne(plus), { cle, precedente, calendrier: "trimestre" });

describe("Propositions d'appréciations", () => {
  it("reprend les bornes validées des mentions automatiques", () => {
    expect([18, 17.999, 16, 14, 12, 10, 9.996, 9.99, 7.67, 6.83, null].map(appreciationAuto)).toEqual([
      "Excellent", "Excellent", "Très bien", "Bien", "Assez bien", "Passable", "Passable", "Insuffisant", "Médiocre",
      "Très faible", null,
    ]);
  });

  it("dit les progrès et les baisses à partir de 1,5 point", () => {
    expect(evolution(12, 10.5)).toBe(1.5);
    expect(evolution(12, null)).toBeNull();
    expect(proposer({}, 10.5)[0]).toContain("En progrès depuis le trimestre précédent.");
    expect(proposer({}, 13.5)[0]).toContain("En baisse depuis le trimestre précédent.");
    for (const precedente of [10.6, 13.4, null, undefined]) {
      expect(proposer({}, precedente).join()).not.toMatch(/progrès|baisse/);
    }
  });

  it("compare la composition et les devoirs, sauf quand un zéro peut être une absence", () => {
    expect(proposer({ composition: 8 })[0]).toContain("La composition est moins réussie que les devoirs.");
    expect(proposer({ composition: 16 })[0]).toContain("La composition est mieux réussie que les devoirs.");
    expect(proposer({ composition: 0 }).join()).not.toMatch(/omposition/);
    expect(proposer({ devoirs: [0, 12] }).join()).not.toMatch(/omposition|irrégulières/);
    expect(proposer({ devoirs: [9, 15] })[0]).toContain("Les notes sont irrégulières.");
  });

  it("parle de comportement pour la conduite", () => {
    const phrases = proposer({ nom: "Conduite", moyenne: 9, interrogations: null, devoirs: [], composition: null });
    expect(phrases.join()).toMatch(/[Cc]onduite|comportement/);
    expect(phrases.join()).not.toMatch(/travail|bases/);
  });

  it("reste utilisable à toute moyenne : phrases distinctes, courtes, sans accord en genre", () => {
    expect(proposer({ moyenne: null })).toEqual([]);
    for (let moyenne = 0; moyenne <= 20; moyenne += 0.5) {
      for (const precedente of [null, moyenne - 2, moyenne + 2]) {
        for (const composition of [2, 12, 19]) {
          for (const cle of ["a", "b", "c", "d", "e", "f"]) {
            const phrases = proposer({ moyenne, composition }, precedente, cle);
            expect(phrases.length).toBeGreaterThan(1);
            expect(new Set(phrases).size).toBe(phrases.length);
            for (const p of phrases) {
              expect(p.length).toBeLessThanOrEqual(130);
              expect(p).not.toMatch(/undefined|null|sérieux|attentif|élève/);
              const morceaux = p.match(/[^.]+\./g)!;
              expect(new Set(morceaux).size).toBe(morceaux.length);
            }
          }
        }
      }
    }
  });

  it("ne donne pas la même phrase à toute la classe", () => {
    const premieres = Array.from({ length: 30 }, (_, i) => proposer({}, null, `inscription-${i}`)[0]);
    expect(new Set(premieres).size).toBeGreaterThan(2);
  });

  it("résume le bulletin pour le conseil", () => {
    const contenu = {
      periode: { rang: 2, nom: "Semestre 2", derniere: true, calendrier: "semestre" },
      moyenne: 11, bilans: [{ rang_periode: 1, nom: "Semestre 1", moyenne: 13, rang: 1, ex_aequo: false }],
      matieres: [
        ligne({ nom: "Conduite", moyenne: 18 }), ligne({ nom: "SVT", moyenne: 15 }), ligne({ nom: "Français", moyenne: 7 }),
        ligne({ nom: "Anglais", moyenne: null }),
      ],
    } as unknown as ContenuBulletin;
    const [premiere] = proposerConseil(contenu, "i1");
    expect(premiere).toContain("En baisse depuis le semestre précédent. Point fort : SVT. À renforcer : Français.");
    expect(premiere).not.toMatch(/Conduite|Anglais/);
    expect(proposerConseil({ ...contenu, moyenne: null }, "i1")).toEqual([]);
  });
});
