import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

import { anglais as t } from "./anglais";
import { EN } from "./en";
import { creerTraducteur, enFrancais, lireLangue } from "./traduire";

/** Tous les textes écrits directement dans t("…"). */
function textesDuCode(dossier: string): string[] {
  return readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const chemin = join(dossier, e.name);
    if (e.isDirectory()) return textesDuCode(chemin);
    if (!/\.tsx?$/.test(e.name) || /\.test\./.test(e.name) || dossier.endsWith("langue")) return [];
    const trouves: string[] = [];
    const visiter = (n: ts.Node) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === "t" && n.arguments[0] && ts.isStringLiteralLike(n.arguments[0])) {
        trouves.push(n.arguments[0].text);
      }
      ts.forEachChild(n, visiter);
    };
    visiter(ts.createSourceFile(chemin, readFileSync(chemin, "utf8"), ts.ScriptTarget.Latest, true));
    return trouves;
  });
}

describe("langue", () => {
  it("traduit chaque texte de l'interface", () => {
    const textes = ["app", "components", "lib"].flatMap(textesDuCode);
    expect(textes.length).toBeGreaterThan(900);
    expect(textes.filter((texte) => t(texte) === texte && !(texte in EN))).toEqual([]);
  });

  it("n'invente aucune valeur dans une traduction", () => {
    const valeurs = (s: string) => s.match(/\{\d+\}/g) ?? [];
    expect(Object.entries(EN).filter(([fr, en]) => valeurs(en).some((v) => !fr.includes(v)))).toEqual([]);
  });

  it("garde le français quand un texte n'est pas traduit", () => {
    expect(t("Un texte jamais traduit.")).toBe("Un texte jamais traduit.");
    expect(enFrancais("{0} fiche{1}", 2, "s")).toBe("2 fiches");
    expect(creerTraducteur("en")("{0} fiche{1}", 0, false)).toBe("0 fiche");
  });

  it("reconnaît les phrases composées par l'API", () => {
    expect(t("Mathématiques : travail pour le 1er janvier")).toBe("Mathematics: homework for 1 January");
    expect(t("Révisez 6 fiches de vos carnets. Entraînez-vous en temps limité, comme le jour du devoir.")).toBe(
      "Review 6 flashcards from your notebooks. Practise against the clock, as on the day of the test.",
    );
    expect(t("Visez 12,5 au prochain devoir pour passer à 11 de moyenne.")).toBe("Aim for 12.5 in the next test to reach an average of 11.");
    expect(t("Lire la page 4.\nRefaire l'exercice.")).toBe("Lire la page 4.\nRefaire l'exercice.");
  });

  it("lit la langue de l'appareil, français par défaut", () => {
    expect([lireLangue("en"), lireLangue("xx"), lireLangue(undefined)]).toEqual(["en", "fr", "fr"]);
  });
});
