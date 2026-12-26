import { scriptInstallation } from "@/lib/app/script-installation";

const origine = (adresse: string | undefined): string[] => {
  try {
    return adresse ? [new URL(adresse).origin] : [];
  } catch {
    return [];
  }
};

/** Empreinte du seul script écrit dans la page par GradeTrack (app/layout.tsx). */
let empreinte: Promise<string> | undefined;
async function calculerEmpreinte(): Promise<string> {
  const texte = new TextEncoder().encode(scriptInstallation(process.env.NODE_ENV === "production"));
  const octets = new Uint8Array(await crypto.subtle.digest("SHA-256", texte));
  return `'sha256-${btoa(String.fromCharCode(...octets))}'`;
}

/**
 * Ce que la page a le droit de charger (Content-Security-Policy). Avec un `nonce`, tiré au sort
 * à chaque visite, seuls les scripts de GradeTrack s'exécutent. Sans `nonce` : les pages publiques,
 * préparées d'avance et sans donnée d'élève ; seuls les scripts venus d'ailleurs y sont refusés.
 */
export async function politique(nonce: string | null): Promise<string> {
  const dev = process.env.NODE_ENV === "development";
  const supabase = origine(process.env.NEXT_PUBLIC_SUPABASE_URL);
  const api = origine(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000");
  empreinte ??= calculerEmpreinte();
  const scripts = nonce ? `'self' 'nonce-${nonce}' 'strict-dynamic' ${await empreinte}` : "'self' 'unsafe-inline'";
  return [
    "default-src 'self'",
    `script-src ${scripts}${dev ? " 'unsafe-eval'" : ""}`,
    // Styles des composants et des formules : une couleur ne peut pas exécuter de code.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    // Images des articles de Wikipédia et Vikidia ; le reste est livré avec l'application.
    "img-src 'self' data: blob: https://upload.wikimedia.org https://download.vikidia.org",
    ["connect-src 'self'", ...api, ...supabase, ...supabase.map((s) => s.replace(/^http/, "ws")), ...(dev ? ["ws:"] : [])].join(" "),
    // Sites de cours, isolés dans leur cadre (lib/ressources/lecture.ts) ; certains redirigent.
    "frame-src https:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}
