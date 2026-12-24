import type { Nouveaute } from "@/lib/api/nouveautes";
import { jourLong, resumeAppel } from "@/lib/classe/appel";
import { afficherMoyenne, afficherRang } from "@/lib/classe/moyennes";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });

/** Titre et détail d'une nouveauté, en mots simples. */
export function decrireNouveaute(n: Nouveaute): { titre: string; detail: string } {
  if (n.type === "note") {
    const resultat =
      n.statut === "note" && n.valeur !== null
        ? `${nombre.format(n.valeur)}/${nombre.format(n.bareme)}`
        : n.statut === "absent"
          ? "absent, compté 0"
          : "dispensé";
    return { titre: `${n.matiere} : ${resultat}`, detail: `${n.titre}${n.corrigee ? " · note corrigée" : ""}` };
  }
  if (n.type === "travail") {
    return { titre: `${n.matiere} : travail pour ${jourLong(n.a_rendre_le)}`, detail: n.travail };
  }
  if (n.type === "quiz") return { titre: `${n.matiere} : nouveau quiz`, detail: n.titre };
  if (n.type === "cours") return { titre: `${n.matiere} : cours prêt à réviser`, detail: n.titre };
  if (n.type === "annonce") return { titre: n.titre, detail: `${n.message}\n${n.etablissement}` };
  if (n.type === "bulletin") {
    const moyenne = n.moyenne === null ? "" : `Moyenne ${afficherMoyenne(n.moyenne)}/20`;
    const rang = n.rang === null ? "" : `rang ${afficherRang(n.rang, n.ex_aequo ?? false)}`;
    return {
      titre: `Bulletin disponible${n.periode ? ` : ${n.periode}` : ""}`,
      detail: [moyenne, rang].filter(Boolean).join(", "),
    };
  }
  const signales = [
    ...Array.from({ length: n.absences }, () => ({ statut: "absent" })),
    ...Array.from({ length: n.retards }, () => ({ statut: "retard" })),
  ];
  const cours = n.absences ? `${n.absences} cours manqué${n.absences > 1 ? "s" : ""}` : "";
  const retards = n.retards ? resumeAppel(signales.filter((s) => s.statut === "retard")) : "";
  return {
    titre: `${[cours, retards].filter(Boolean).join(", ")}, ${jourLong(n.jour)}`,
    detail: `${[...new Set(n.matieres)].join(", ")} · ${n.justifie ? "justifié" : "à justifier"}`,
  };
}

/** Arrivé depuis la dernière lecture. À la première visite, rien n'est signalé. */
export function estNouveau(n: Nouveaute, luLe: string | null): boolean {
  return luLe !== null && Date.parse(n.le) > Date.parse(luLe);
}

/** « aujourd’hui », « hier », puis la date. */
export function quand(iso: string, maintenant = new Date()): string {
  const jour = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const date = new Date(iso);
  const ecart = Math.round((jour(maintenant) - jour(date)) / 86_400_000);
  if (ecart <= 0) return "aujourd’hui";
  if (ecart === 1) return "hier";
  return date.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}
