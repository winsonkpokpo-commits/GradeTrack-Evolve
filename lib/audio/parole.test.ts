import { describe, expect, it } from "vitest";

import { decouperPhrases, pourLaVoix, voixFrancaise } from "@/lib/audio/parole";

const voix = (lang: string, localService: boolean, name = lang) => ({ lang, localService, name }) as SpeechSynthesisVoice;

describe("Texte lu à voix haute", () => {
  it("dit les symboles", () => {
    expect(pourLaVoix("U = R × I [1].")).toBe("U égale R fois I.");
    expect(pourLaVoix("AM/AB = AN/AC")).toBe("AM sur AB égale AN sur AC");
    expect(pourLaVoix("x - 3 ≥ 5²")).toBe("x moins 3 supérieur ou égal à 5 au carré");
    expect(pourLaVoix("90 km/h à 25 °C")).toBe("90 kilomètres par heure à 25 degrés Celsius");
  });

  it("laisse les mots, les dates et les tirets", () => {
    for (const t of ["La guerre de 1914 - 1918", "et/ou", "Peut-être demain - ou jamais"]) expect(pourLaVoix(t)).toBe(t);
    expect(pourLaVoix("Le 01/08/1960")).toBe("Le 01 08 1960");
  });

  it("coupe en phrases courtes sans perdre un mot", () => {
    expect(decouperPhrases("Un. Deux ! Trois : quatre")).toEqual(["Un.", "Deux !", "Trois :", "quatre"]);
    const long = `${"mot ".repeat(60)}, ${"x".repeat(400)}`;
    const phrases = decouperPhrases(long);
    expect(Math.max(...phrases.map((p) => p.length))).toBeLessThanOrEqual(180);
    expect(phrases.join("").replace(/\s/g, "")).toBe(long.replace(/\s/g, ""));
    expect(decouperPhrases("  ")).toEqual([]);
  });

  it("préfère une voix française installée", () => {
    expect(voixFrancaise([])).toBeUndefined();
    expect(voixFrancaise([voix("en-US", true)])).toBeNull();
    expect(voixFrancaise([voix("fr-FR", false), voix("fr_CA", true), voix("en-US", true)])?.lang).toBe("fr_CA");
    expect(voixFrancaise([voix("fr-CA", true), voix("fr-FR", true)])?.lang).toBe("fr-FR");
  });
});
