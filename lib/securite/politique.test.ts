import { createHash } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { scriptInstallation } from "@/lib/app/script-installation";
import { politique } from "@/lib/securite/politique";
import { middleware } from "@/middleware";

let recue: string | null = null;
vi.mock("@/lib/supabase/middleware", () => ({
  updateSession: vi.fn(async (request: NextRequest) => {
    recue = request.headers.get("content-security-policy");
    return NextResponse.next({ request });
  }),
}));

const regle = (csp: string | null, nom: string) => csp?.split("; ").find((r) => r.startsWith(`${nom} `)) ?? "";
const visiter = async (chemin: string, headers = {}) =>
  (await middleware(new NextRequest(`https://exemple.test${chemin}`, { headers }))).headers.get("content-security-policy");

describe("protections du navigateur", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://projet.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.exemple.test/v1");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("tire un code à chaque visite d'une page connectée et le transmet à Next.js", async () => {
    const [a, b] = [await visiter("/dashboard"), await visiter("/dashboard", { "content-security-policy": "script-src *" })];
    expect(regle(a, "script-src")).toMatch(/'nonce-[\w+/=]{20,}' 'strict-dynamic'/);
    expect(regle(a, "script-src")).not.toContain("unsafe-inline");
    expect(a).not.toBe(b);
    // La règle envoyée par le visiteur est remplacée.
    expect(recue).toBe(b);
  });

  it("accepte le script de la page par son empreinte", async () => {
    const attendu = createHash("sha256").update(scriptInstallation(false)).digest("base64");
    expect(await politique("x")).toContain(`'sha256-${attendu}'`);
  });

  it("garde les pages publiques préparées d'avance, sans script venu d'ailleurs", async () => {
    for (const chemin of ["/", "/login", "/questions", "/confidentialite"]) {
      expect(regle(await visiter(chemin), "script-src")).toBe("script-src 'self' 'unsafe-inline'");
    }
  });

  it("limite les échanges à l'API et à Supabase, et refuse d'être affiché ailleurs", async () => {
    const csp = await politique(null);
    expect(regle(csp, "connect-src")).toBe(
      "connect-src 'self' https://api.exemple.test https://projet.supabase.co wss://projet.supabase.co",
    );
    expect(csp).toContain("frame-ancestors 'none'");
  });
});
