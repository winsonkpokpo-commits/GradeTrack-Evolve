import { afterEach, describe, expect, it, vi } from "vitest";

import { ajouterPdf, ajouterTexte, rechercherCarnet, segmentsExtrait } from "@/lib/api/carnets";

function reponseFetch(corps: unknown, status = 200) {
  return Promise.resolve({ ok: status < 400, status, json: async () => corps });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API des carnets", () => {
  it("envoie un PDF en multipart, sans imposer le type JSON", async () => {
    const fetchMock = vi.fn().mockReturnValue(reponseFetch({ id: "s1" }, 201));
    vi.stubGlobal("fetch", fetchMock);
    const fichier = new File(["%PDF-1.4"], "cours.pdf", { type: "application/pdf" });

    await ajouterPdf("c1", fichier, "  Chapitre 2 ");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/carnets\/c1\/sources\/pdf$/);
    expect(init.body).toBeInstanceOf(FormData);
    expect((init.body as FormData).get("titre")).toBe("Chapitre 2");
    expect(init.headers["Content-Type"]).toBeUndefined();
    expect(init.headers.Authorization).toBe("Bearer jeton-test");
  });

  it("envoie un texte en JSON", async () => {
    const fetchMock = vi.fn().mockReturnValue(reponseFetch({ id: "s1" }, 201));
    vi.stubGlobal("fetch", fetchMock);

    await ajouterTexte("c1", { titre: "Cours", contenu: "Texte" });

    const [, init] = fetchMock.mock.calls[0];
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ titre: "Cours", contenu: "Texte" });
  });

  it("encode la requête de recherche", async () => {
    const fetchMock = vi.fn().mockReturnValue(reponseFetch([]));
    vi.stubGlobal("fetch", fetchMock);

    await rechercherCarnet("c1", "loi d'Ohm & série");

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/recherche\?q=loi%20d'Ohm%20%26%20s%C3%A9rie$/);
  });

  it("découpe un extrait surligné sans interpréter de HTML", () => {
    expect(segmentsExtrait("Les ⟦résistances⟧ en <b>série</b> ⟦s'additionnent⟧.")).toEqual([
      { texte: "Les ", trouve: false },
      { texte: "résistances", trouve: true },
      { texte: " en <b>série</b> ", trouve: false },
      { texte: "s'additionnent", trouve: true },
      { texte: ".", trouve: false },
    ]);
    expect(segmentsExtrait("aucun terme")).toEqual([{ texte: "aucun terme", trouve: false }]);
  });
});
