import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchRessources, fetchSuggestionsRessources } from "@/lib/api/ressources";

function reponseFetch(corps: unknown) {
  return Promise.resolve({ ok: true, status: 200, json: async () => corps });
}

const ANCIENNE_LIGNE = {
  id: "r1",
  titre: "Lumni",
  url: "https://www.lumni.fr/",
  categorie: null,
  description: null,
  matiere_id: null,
  tags: ["révisions"],
  feedback_utile: null,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API des ressources", () => {
  it("complète une ressource servie par une API antérieure à 0027", async () => {
    vi.stubGlobal("fetch", vi.fn().mockReturnValue(reponseFetch([ANCIENNE_LIGNE])));

    const [ressource] = await fetchRessources();

    expect(ressource.matieres).toEqual([]);
    expect(ressource.niveaux).toEqual([]);
    expect(ressource.tags).toEqual(["révisions"]);
  });

  it("complète aussi les ressources des suggestions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(
        reponseFetch([
          { matiere_id: "m1", matiere_nom: "PCT", code: "PHC", moyenne: 7, ressources: [ANCIENNE_LIGNE] },
        ]),
      ),
    );

    const [suggestion] = await fetchSuggestionsRessources();

    expect(suggestion.ressources[0].niveaux).toEqual([]);
  });
});
