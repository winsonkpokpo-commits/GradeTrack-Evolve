// Test de charge en lecture seule : N eleves virtuels parcourent leurs pages
// (tableau de bord, carnets, ressources, planification) avec des pauses de
// lecture, contre l'API deployee. Aucune ecriture, aucun appel IA.
//
//   npm run charge                    # 50 eleves, 3 minutes
//   npm run charge -- 20 60           # 20 eleves, 60 secondes
//
// Compte : un eleve de TEST aux donnees fictives, prepare sans mot de passe a
// retenir par « npm run charge:preparer » (identifiants dans .env.charge.local,
// ignore par Git ; SQL a executer une fois dans Supabase), puis supprime par
// « npm run charge:nettoyer ». GT_API_URL (facultatif) change l'API visee.
// L'URL Supabase et la cle publique viennent de .env.local. Le mot de passe
// n'est jamais affiche. Tous les eleves virtuels partagent ce compte : la
// charge cote API et base est la meme, seules les donnees lues sont communes.
import fs from "node:fs";

for (const fichier of [".env.local", ".env.charge.local"]) {
  if (fs.existsSync(fichier)) process.loadEnvFile(fichier);
}

const ELEVES = Number(process.argv[2] ?? 50);
const DUREE_S = Number(process.argv[3] ?? 180);
const MONTEE_S = Math.min(30, DUREE_S / 3); // arrivee progressive des eleves
const API = (process.env.GT_API_URL ?? "https://gradetrack-api-synthetic-preview.onrender.com").replace(/\/+$/, "");
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const CLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SEUIL_P95_MS = Number(process.env.GT_SEUIL_P95_MS ?? 1500);
const SEUIL_ERREURS = Number(process.env.GT_SEUIL_ERREURS ?? 0.01);

// Ce qu'ouvre chaque page (appels en parallele, comme le navigateur).
const PAGES = {
  "tableau de bord": ["/maitrise", "/revisions", "/notes", "/recommandations", "/matieres", "/trimestres", "/classes/liaisons"],
  carnets: ["/carnets", "/revisions"],
  notes: ["/notes", "/matieres", "/trimestres", "/notes/provenance"],
  ressources: ["/ressources/suggestions", "/ressources"],
  planification: ["/plans-etude", "/disponibilites", "/classes/emploi-du-temps/eleve"],
};
// Le tableau de bord est la page la plus ouverte.
const PARCOURS = ["tableau de bord", "tableau de bord", "carnets", "notes", "ressources", "planification"];

function manque(nom) {
  console.error(`Variable manquante : ${nom}. Lancez d'abord npm run charge:preparer.`);
  process.exit(2);
}
if (!SUPABASE) manque("NEXT_PUBLIC_SUPABASE_URL");
if (!CLE) manque("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
if (!process.env.GT_EMAIL) manque("GT_EMAIL");
if (!process.env.GT_PASSWORD) manque("GT_PASSWORD");

const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const hasard = (min, max) => min + Math.random() * (max - min);

async function connexion() {
  const reponse = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: CLE, "Content-Type": "application/json" },
    body: JSON.stringify({ email: process.env.GT_EMAIL, password: process.env.GT_PASSWORD }),
  });
  if (!reponse.ok) {
    console.error(
      `Connexion du compte de test refusee (HTTP ${reponse.status}). ` +
        "Le compte existe-t-il ? Executez scripts/charge/compte_charge.local.sql dans Supabase " +
        "(fichier cree par npm run charge:preparer).",
    );
    process.exit(2);
  }
  return (await reponse.json()).access_token;
}

async function reveiller() {
  // Render gratuit se met en veille : le premier appel peut prendre ~1 minute.
  const debut = Date.now();
  for (let essai = 0; essai < 20; essai += 1) {
    try {
      const r = await fetch(`${API}/health`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) return Date.now() - debut;
    } catch {
      // encore endormie
    }
    await attendre(5000);
  }
  console.error("L'API ne repond pas a /health apres 2 minutes.");
  process.exit(2);
}

const mesures = new Map(); // chemin -> { durees: [], erreurs: {} }
function noter(chemin, duree, statut) {
  const m = mesures.get(chemin) ?? { durees: [], erreurs: {} };
  m.durees.push(duree);
  if (statut !== 200) m.erreurs[statut] = (m.erreurs[statut] ?? 0) + 1;
  mesures.set(chemin, m);
}

async function appel(chemin, jeton) {
  const debut = performance.now();
  let statut;
  try {
    const r = await fetch(`${API}${chemin}`, {
      headers: { Authorization: `Bearer ${jeton}` },
      signal: AbortSignal.timeout(30000),
    });
    await r.arrayBuffer();
    statut = r.status;
  } catch (erreur) {
    statut = erreur.name === "TimeoutError" ? "delai" : "reseau";
  }
  noter(chemin, performance.now() - debut, statut);
}

async function eleveVirtuel(numero, jeton, fin) {
  await attendre((numero / ELEVES) * MONTEE_S * 1000);
  let pages = 0;
  while (Date.now() < fin) {
    const page = PARCOURS[Math.floor(Math.random() * PARCOURS.length)];
    await Promise.all(PAGES[page].map((chemin) => appel(chemin, jeton)));
    pages += 1;
    await attendre(hasard(2000, 6000)); // temps de lecture
  }
  return pages;
}

function centile(triees, p) {
  if (!triees.length) return 0;
  return triees[Math.min(triees.length - 1, Math.ceil((p / 100) * triees.length) - 1)];
}

const ms = (v) => `${Math.round(v)} ms`;

const jeton = await connexion();
const reveil = await reveiller();
console.log(`API ${API} prete (reveil : ${ms(reveil)}).`);
console.log(`${ELEVES} eleves virtuels pendant ${DUREE_S} s (arrivee progressive sur ${MONTEE_S} s)...`);

const debut = Date.now();
const fin = debut + DUREE_S * 1000;
const pages = await Promise.all(Array.from({ length: ELEVES }, (_, i) => eleveVirtuel(i, jeton, fin)));
const secondes = (Date.now() - debut) / 1000;

let total = 0;
let erreurs = 0;
const toutes = [];
const lignes = [];
for (const [chemin, m] of [...mesures].sort()) {
  const triees = [...m.durees].sort((a, b) => a - b);
  const nbErreurs = Object.values(m.erreurs).reduce((a, b) => a + b, 0);
  total += triees.length;
  erreurs += nbErreurs;
  toutes.push(...triees);
  lignes.push({
    chemin,
    appels: triees.length,
    p50: ms(centile(triees, 50)),
    p95: ms(centile(triees, 95)),
    p99: ms(centile(triees, 99)),
    erreurs: nbErreurs ? JSON.stringify(m.erreurs) : "0",
  });
}
toutes.sort((a, b) => a - b);
console.table(lignes);

const p95 = centile(toutes, 95);
const tauxErreurs = total ? erreurs / total : 1;
console.log(
  `Pages ouvertes : ${pages.reduce((a, b) => a + b, 0)} ; appels : ${total} (${(total / secondes).toFixed(1)}/s) ; ` +
    `p50 ${ms(centile(toutes, 50))}, p95 ${ms(p95)}, p99 ${ms(centile(toutes, 99))} ; ` +
    `erreurs ${(tauxErreurs * 100).toFixed(2)} %.`,
);
const reussi = p95 <= SEUIL_P95_MS && tauxErreurs <= SEUIL_ERREURS;
console.log(
  reussi
    ? `OK : p95 <= ${SEUIL_P95_MS} ms et erreurs <= ${SEUIL_ERREURS * 100} %.`
    : `ECHEC : objectif p95 <= ${SEUIL_P95_MS} ms et erreurs <= ${SEUIL_ERREURS * 100} %.`,
);
process.exit(reussi ? 0 : 1);
