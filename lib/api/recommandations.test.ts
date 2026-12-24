import { expect, it, vi } from "vitest";

import { fetchRecommandations } from "@/lib/api/recommandations";

it("charge les conseils avec le jeton de session", async () => {
  const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, json: async () => [{ id: "general" }] });
  vi.stubGlobal("fetch", fetchMock);

  await expect(fetchRecommandations()).resolves.toEqual([{ id: "general" }]);

  const [url, init] = fetchMock.mock.calls[0];
  expect(url).toBe("http://localhost:8000/recommandations");
  expect((init as RequestInit).headers).toMatchObject({ Authorization: "Bearer jeton-test" });
  vi.unstubAllGlobals();
});
