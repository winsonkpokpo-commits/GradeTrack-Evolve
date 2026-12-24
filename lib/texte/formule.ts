/** Une formule LaTeX en signes simples : pour la voix, les résumés, et si le dessin n'est pas possible. */

const NOMS: Record<string, string> = {
  times: "×", cdot: "⋅", div: "÷", pm: "±", mp: "∓", ast: "×",
  le: "≤", leq: "≤", leqslant: "≤", ge: "≥", geq: "≥", geqslant: "≥", ne: "≠", neq: "≠",
  approx: "≈", simeq: "≈", sim: "∼", equiv: "≡", propto: "∝", infty: "∞", degree: "°", circ: "°",
  to: "→", rightarrow: "→", longrightarrow: "→", leftarrow: "←", Rightarrow: "⇒", implies: "⇒",
  Leftrightarrow: "⇔", iff: "⇔", leftrightarrow: "↔", rightleftharpoons: "⇌",
  in: "∈", notin: "∉", subset: "⊂", cup: "∪", cap: "∩", emptyset: "∅", varnothing: "∅",
  forall: "∀", exists: "∃", sum: "Σ", prod: "Π", int: "∫", partial: "∂", nabla: "∇", angle: "∠",
  perp: "⊥", parallel: "∥", widehat: "", hat: "", ldots: "…", dots: "…", cdots: "…", prime: "′",
  quad: " ", qquad: " ", left: "", right: "", displaystyle: "", limits: "",
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", eta: "η", theta: "θ",
  lambda: "λ", mu: "μ", nu: "ν", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", phi: "φ", varphi: "φ",
  chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π",
  Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};
const ENSEMBLES: Record<string, string> = { R: "ℝ", N: "ℕ", Z: "ℤ", Q: "ℚ", C: "ℂ", D: "𝔻" };
const HAUT: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  "+": "⁺", "-": "⁻", "−": "⁻", n: "ⁿ",
};
const BAS: Record<string, string> = {
  "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉",
};

const seul = (t: string) => /^(?:[\p{L}\d.,²³]*|\\[A-Za-z]+)$/u.test(t);
const groupe = (t: string) => (seul(t.trim()) ? t.trim() : `(${t.trim()})`);

function exposant(valeur: string): string {
  const v = valeur.trim();
  if (/^(\\circ|°)$/.test(v)) return "°";
  return [...v].every((c) => HAUT[c]) ? [...v].map((c) => HAUT[c]).join("") : `^${groupe(v)}`;
}

function indice(valeur: string): string {
  const v = valeur.trim();
  return [...v].every((c) => BAS[c]) ? [...v].map((c) => BAS[c]).join("") : `_${v}`;
}

export function formuleEnClair(latex: string): string {
  // Accolades écrites pour de vrai (un ensemble) : mises de côté pendant la lecture des groupes.
  let t = latex.replace(/\\\{/g, "\uE002").replace(/\\\}/g, "\uE003");
  t = t.replace(/\\(?:begin|end)\{[a-z*]+\}/g, " ").replace(/\\\\/g, " ; ").replace(/&/g, " ");
  // Du groupe le plus intérieur vers l'extérieur.
  for (let tour = 0; tour < 12; tour++) {
    const avant = t;
    t = t
      .replace(/\\mathbb\s*\{?\s*([RNZQCD])\s*\}?/g, (_, e: string) => ENSEMBLES[e])
      .replace(/\\(?:text|textbf|textit|textrm|mathrm|mathbf|mathit|operatorname|vec|overrightarrow|overline|bar|boxed|widehat|hat)\s*\{([^{}]*)\}/g, "$1")
      .replace(/\^\s*\{([^{}]*)\}/g, (_, v: string) => exposant(v))
      .replace(/_\s*\{([^{}]*)\}/g, (_, v: string) => indice(v))
      .replace(/\\sqrt\s*\[([^\]]*)\]\s*\{([^{}]*)\}/g, (_, n: string, v: string) => `${exposant(n)}√${groupe(v)}`)
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, (_, v: string) => `√${groupe(v)}`)
      .replace(/\\[dtc]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a: string, b: string) => `${groupe(a)}/${groupe(b)}`);
    if (t === avant) break;
  }
  return t
    .replace(/\^\s*(\\circ|[^\s\\{}])/g, (_, v: string) => exposant(v))
    .replace(/_\s*([^\s\\{}])/g, (_, v: string) => indice(v))
    .replace(/\\([A-Za-z]+)[ ]?/g, (tout, nom: string) => {
      const espace = tout.endsWith(" ") ? " " : "";
      return (NOMS[nom] ?? nom) + espace;
    })
    .replace(/\\[,;:! ]/g, " ")
    .replace(/\\([%$#&_])/g, "$1")
    .replace(/[{}\\]/g, "")
    .replace(/\uE002/g, "{")
    .replace(/\uE003/g, "}")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}
