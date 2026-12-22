// Supprime le compte eleve de TEST du test de charge par la suppression de
// compte de l'application (POST /compte/supprimer, migration 0034), puis
// efface les fichiers locaux du compte.
//
//   npm run charge:nettoyer
import fs from "node:fs";

const FICHIER_ENV = ".env.charge.local";
const FICHIER_SQL = "scripts/charge/compte_charge.local.sql";

for (const fichier of [".env.local", FICHIER_ENV]) {
  if (fs.existsSync(fichier)) process.loadEnvFile(fichier);
}
const API = (process.env.GT_API_URL ?? "https://gradetrack-api-synthetic-preview.onrender.com").replace(/\/+$/, "");
const SUPABASE = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, "");
const CLE = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const { GT_EMAIL: email, GT_PASSWORD: motDePasse } = process.env;

if (!email || !motDePasse) {
  console.log(`Aucun compte de test dans ${FICHIER_ENV} : rien a supprimer.`);
  process.exit(0);
}
if (!email.endsWith("@gradetrack.test")) {
  // Garde-fou : ce script ne supprime que les comptes crees par charge:preparer.
  console.error(`${email} n'est pas un compte de test (@gradetrack.test) : suppression refusee.`);
  process.exit(2);
}
if (!SUPABASE || !CLE) {
  console.error("NEXT_PUBLIC_SUPABASE_URL ou la cle publique manque (.env.local).");
  process.exit(2);
}

function effacerFichiers() {
  for (const fichier of [FICHIER_ENV, FICHIER_SQL]) fs.rmSync(fichier, { force: true });
  console.log(`Fichiers locaux effaces : ${FICHIER_ENV}, ${FICHIER_SQL}.`);
}

const connexion = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, {
  method: "POST",
  headers: { apikey: CLE, "Content-Type": "application/json" },
  body: JSON.stringify({ email, password: motDePasse }),
});
if (connexion.status === 400) {
  console.log(`${email} n'existe plus (ou n'a jamais ete cree dans Supabase).`);
  effacerFichiers();
  process.exit(0);
}
if (!connexion.ok) {
  console.error(`Connexion du compte de test impossible (HTTP ${connexion.status}).`);
  process.exit(1);
}
const { access_token: jeton } = await connexion.json();

const suppression = await fetch(`${API}/compte/supprimer`, {
  method: "POST",
  headers: { Authorization: `Bearer ${jeton}`, "Content-Type": "application/json" },
  body: JSON.stringify({ confirmation: "SUPPRIMER" }),
  signal: AbortSignal.timeout(120000),
});
if (suppression.status !== 204) {
  console.error(
    `Suppression refusee par l'API (HTTP ${suppression.status}) : ${await suppression.text()}\n` +
      "Verifiez que 0034 est appliquee dans Supabase et que Render a ete redeploye.",
  );
  process.exit(1);
}
console.log(`Compte ${email} et toutes ses donnees supprimes par l'application.`);
effacerFichiers();
