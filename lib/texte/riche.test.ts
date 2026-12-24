import { describe, expect, it } from "vitest";

import { formuleEnClair } from "@/lib/texte/formule";
import { lireBlocs, lireEnLigne, sansMarques } from "@/lib/texte/riche";

const latex = String.raw;

describe("formuleEnClair", () => {
  it.each([
    [latex`U = R \times I`, "U = R × I"],
    [latex`\frac{a}{b}`, "a/b"],
    [latex`x = \frac{-b \pm \sqrt{\Delta}}{2a}`, "x = (-b ± √Δ)/2a"],
    [latex`\sqrt[3]{x+1}`, "³√(x+1)"],
    [latex`x^{2} + y^2 = 10^{-3}`, "x² + y² = 10⁻³"],
    [latex`H_2O \rightarrow H_{2}`, "H₂O → H₂"],
    [latex`x \in \mathbb{R}, \; x \geq 0`, "x ∈ ℝ, x ≥ 0"],
    [latex`\left( \dfrac{1}{2} \right)^{n+1}`, "( 1/2 )ⁿ⁺¹"],
    [latex`S = \{1 ; 2\}`, "S = {1 ; 2}"],
    [latex`\vec{AB} = 25\,\text{cm}`, "AB = 25 cm"],
    [latex`90^\circ`, "90°"],
  ])("%s", (entree, attendu) => expect(formuleEnClair(entree)).toBe(attendu));
});

describe("texte de l'IA", () => {
  it("sépare le gras, l'italique et les formules", () => {
    expect(lireEnLigne(latex`La **loi d'Ohm** : $U = R \times I$, *simple*.`)).toEqual([
      { type: "texte", texte: "La " },
      { type: "gras", enfants: [{ type: "texte", texte: "loi d'Ohm" }] },
      { type: "texte", texte: " : " },
      { type: "formule", formule: { latex: latex`U = R \times I`, bloc: false } },
      { type: "texte", texte: ", " },
      { type: "italique", enfants: [{ type: "texte", texte: "simple" }] },
      { type: "texte", texte: "." },
    ]);
  });

  it("laisse tranquille ce qui n'est pas une marque", () => {
    for (const texte of ["2 * 3 * 4 = 24", "5 $ et 6 $", "de 5$ à 10$", "La cellule est ____ et ____.", "[1] puis [?]", "a_b"]) {
      expect(lireEnLigne(texte)).toEqual([{ type: "texte", texte }]);
    }
  });

  it("reconnaît toutes les écritures de formule", () => {
    for (const texte of [latex`\(x^2\)`, latex`\[x^2\]`, "$x^2$", "$$\nx^2\n$$"]) {
      const [noeud] = lireEnLigne(texte);
      expect(noeud).toMatchObject({ type: "formule", formule: { latex: "x^2" } });
    }
  });

  it("rend lisible une formule sans dollars", () => {
    expect(sansMarques(latex`On a \frac{1}{2} \times 4 = 2` + "\nx^2 = 9")).toBe("On a 1/2 × 4 = 2\nx² = 9");
  });

  it("lit titres, listes et paragraphes", () => {
    const blocs = lireBlocs("### Méthode\nOn suit :\n1. Lire\n\n2. **Poser**\n- a\n* b\n\nFin [1]");
    expect(blocs.map((b) => (b.type === "liste" ? [b.ordonnee, b.elements.length] : b.type))).toEqual([
      "titre", "paragraphe", [true, 2], [false, 2], "paragraphe",
    ]);
  });
});
