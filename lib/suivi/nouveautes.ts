import type { Nouveaute } from "@/lib/api/nouveautes";
import { jourLong, resumeAppel } from "@/lib/classe/appel";
import { afficherMoyenne, afficherRang } from "@/lib/classe/moyennes";
import { parLocale } from "@/lib/langue/formats";
import { enFrancais, type Traducteur } from "@/lib/langue/traduire";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));

/** Titre et détail d'une nouveauté, en mots simples. */
export function decrireNouveaute(n: Nouveaute, t: Traducteur = enFrancais): { titre: string; detail: string } {
  if (n.type === "note") {
    const resultat =
      n.statut === "note" && n.valeur !== null
        ? `${nombre(t).format(n.valeur)}/${nombre(t).format(n.bareme)}`
        : n.statut === "absent"
          ? t("absent, compté 0")
          : t("dispensé");
    return { titre: t("{0} : {1}", t(n.matiere), resultat), detail: `${t(n.titre)}${n.corrigee ? t(" · note corrigée") : ""}` };
  }
  if (n.type === "travail") {
    return { titre: t("{0} : travail pour {1}", t(n.matiere), jourLong(n.a_rendre_le, t)), detail: n.travail };
  }
  if (n.type === "quiz") return { titre: t("{0} : nouveau quiz", t(n.matiere)), detail: n.titre };
  if (n.type === "exercice") return { titre: t("{0} : nouvel exercice", t(n.matiere)), detail: n.titre };
  if (n.type === "rattrapage") return { titre: t("{0} : à reprendre, pas à pas", t(n.matiere)), detail: n.titre };
  if (n.type === "cours") return { titre: t("{0} : cours prêt à réviser", t(n.matiere)), detail: n.titre };
  if (n.type === "annonce") return { titre: n.titre, detail: `${n.message}\n${n.etablissement}` };
  if (n.type === "bulletin") {
    const moyenne = n.moyenne === null ? "" : t("Moyenne {0}/20", afficherMoyenne(n.moyenne, t));
    const rang = n.rang === null ? "" : t("rang {0}", afficherRang(n.rang, n.ex_aequo ?? false, t));
    return {
      titre: n.periode ? t("Bulletin disponible : {0}", t(n.periode)) : t("Bulletin disponible"),
      detail: [moyenne, rang].filter(Boolean).join(", "),
    };
  }
  const signales = [
    ...Array.from({ length: n.absences }, () => ({ statut: "absent" })),
    ...Array.from({ length: n.retards }, () => ({ statut: "retard" })),
  ];
  const cours = n.absences ? t("{0} cours manqué{1}", n.absences, n.absences > 1 && "s") : "";
  const retards = n.retards ? resumeAppel(signales.filter((s) => s.statut === "retard"), t) : "";
  return {
    titre: `${[cours, retards].filter(Boolean).join(", ")}, ${jourLong(n.jour, t)}`,
    detail: `${[...new Set(n.matieres)].map((m) => t(m)).join(", ")} · ${n.justifie ? t("justifié") : t("à justifier")}`,
  };
}

/** Arrivé depuis la dernière lecture. À la première visite, rien n'est signalé. */
export function estNouveau(n: Nouveaute, luLe: string | null): boolean {
  return luLe !== null && Date.parse(n.le) > Date.parse(luLe);
}

/** « aujourd’hui », « hier », puis la date. */
export function quand(iso: string, maintenant = new Date(), t: Traducteur = enFrancais): string {
  const jour = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const date = new Date(iso);
  const ecart = Math.round((jour(maintenant) - jour(date)) / 86_400_000);
  if (ecart <= 0) return t("aujourd’hui");
  if (ecart === 1) return t("hier");
  return date.toLocaleDateString(t.locale, { day: "numeric", month: "long" });
}
