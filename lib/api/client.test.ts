import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { appelApi } from "@/lib/api/client";

const reseau = vi.fn();

describe("appelApi", () => {
  beforeEach(() => {
    reseau.mockReset();
    reseau.mockImplementation(async () => Response.json({ notes: [12] }));
    vi.stubGlobal("fetch", reseau);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("partage une lecture identique en cours, sans partager l'objet", async () => {
    const [a, b] = await Promise.all([
      appelApi<{ notes: number[] }>("/notes"),
      appelApi<{ notes: number[] }>("/notes"),
      appelApi("/matieres"),
    ]);
    expect(reseau).toHaveBeenCalledTimes(2);
    a.notes.push(20);
    expect(b.notes).toEqual([12]);
  });

  it("relit après la réponse et ne garde pas une erreur", async () => {
    reseau.mockResolvedValueOnce(Response.json({ detail: "panne" }, { status: 500 }));
    await expect(appelApi("/notes")).rejects.toThrow("panne");
    await appelApi("/notes");
    await appelApi("/notes");
    expect(reseau).toHaveBeenCalledTimes(3);
  });

  it("ne rend jamais une lecture commencée avant une écriture", async () => {
    let repondre: (r: Response) => void = () => {};
    reseau.mockImplementationOnce(() => new Promise((suite) => (repondre = suite)));
    const ancienne = appelApi("/notes");
    await vi.waitFor(() => expect(reseau).toHaveBeenCalledTimes(1));
    await appelApi("/notes", { method: "POST", body: "{}" });
    reseau.mockResolvedValueOnce(Response.json({ notes: [12, 15] }));
    expect(await appelApi("/notes")).toEqual({ notes: [12, 15] });
    repondre(Response.json({ notes: [12] }));
    expect(await ancienne).toEqual({ notes: [12] });
  });
});
