import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  fetchRecommandations,
  genererRecommandations,
} from "@/lib/api/recommandations";

const API_BASE_HTTP = "http://localhost:8000";

const LIGNE_API = {
  id: "r1",
  eleve_id: "e1",
  type: "conseil",
  titre: "Renforcer la moyenne générale",
  contenu: "Planifiez des révisions régulières.",
  priorite: "haute",
  statut: "non_lue",
  created_at: "2026-11-14T12:00:00Z",
};

function reponseFetch(corps: unknown) {
  return Promise.resolve({
    ok: true,
    status: 200,
    json: async () => corps,
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("API des recommandations", () => {
  it("charge et convertit les recommandations avec le jeton de session", async () => {
    const fetchMock = vi.fn().mockReturnValue(reponseFetch([LIGNE_API]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchRecommandations()).resolves.toEqual([
      {
        id: "r1",
        type: "conseil",
        titre: "Renforcer la moyenne générale",
        contenu: "Planifiez des révisions régulières.",
        priorite: "haute",
        statut: "non_lue",
        createdAt: "2026-11-14T12:00:00Z",
      },
    ]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_HTTP}/recommandations`);
    expect((init as RequestInit).headers).toMatchObject({
      Authorization: "Bearer jeton-test",
    });
  });

  it("génère puis laisse le composant recharger la liste persistée", async () => {
    const fetchMock = vi.fn().mockReturnValue(reponseFetch([LIGNE_API]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(genererRecommandations()).resolves.toHaveLength(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_HTTP}/recommandations/generer`);
    expect((init as RequestInit).method).toBe("POST");
    expect((init as RequestInit).body).toBeUndefined();
  });
});
