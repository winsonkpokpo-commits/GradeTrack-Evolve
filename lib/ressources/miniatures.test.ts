import { readdirSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { miniatureDe, siteDe } from "@/lib/ressources/miniatures";

describe("miniatures", () => {
  it("reconnaît le site, et ne devine pas pour un inconnu", () => {
    expect(miniatureDe("https://www.lumni.fr/video/1")).toBe("/ressources/lumni.fr.webp");
    expect(miniatureDe("https://lumni.fr.exemple.test/")).toBeNull();
    expect(siteDe("pas une adresse")).toBe("");
  });

  it("a une image pour chaque site déclaré, et aucune image oubliée", () => {
    const sites = [...readFileSync("lib/ressources/miniatures.ts", "utf8").matchAll(/^ {2}"([^"]+)",$/gm)].map((m) => `${m[1]}.webp`);
    expect(readdirSync("public/ressources").sort()).toEqual(sites.sort());
  });
});
