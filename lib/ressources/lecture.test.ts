import { describe, expect, it } from "vitest";

import { modeLecture } from "@/lib/ressources/lecture";

describe("modeLecture", () => {
  it.each([
    ["https://fr.vikidia.org/wiki/Triangle", "article"],
    ["https://fr.vikidia.org/", null],
    ["https://phet.colorado.edu/sims/html/area-builder/latest/area-builder_fr.html", "cadre"],
    ["https://phet.colorado.edu/fr/", null],
    ["https://www.geogebra.org/", "cadre"],
    ["https://www.lumni.fr/", null],
    ["https://fr.khanacademy.org/", null],
    ["https://www.geogebra.org.pirate.example/", null],
    ["http://www.geogebra.org/", null],
    ["javascript:alert(1)", null],
    ["pas une adresse", null],
  ])("%s", (url, attendu) => {
    expect(modeLecture(url)).toBe(attendu);
  });
});
