"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, CalendarX, FileText, Layers, ListChecks, Megaphone, PenLine, RotateCcw } from "lucide-react";

import { boutonPrincipal } from "@/components/ui/boutons";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { fetchNouveautes, marquerNouveautesLues, type FilNouveautes, type Nouveaute } from "@/lib/api/nouveautes";
import { useT } from "@/lib/langue/contexte";
import { decrireNouveaute, estNouveau, quand } from "@/lib/suivi/nouveautes";

const VISIBLES = 5;
const ICONES = { note: PenLine, absence: CalendarX, bulletin: FileText, travail: BookOpen, quiz: ListChecks, exercice: PenLine, rattrapage: RotateCcw, cours: Layers, annonce: Megaphone };

function Ligne({ n, nouveau, prenom }: { n: Nouveaute; nouveau: boolean; prenom: boolean }) {
  const t = useT();
  const Icone = ICONES[n.type];
  const { titre, detail } = decrireNouveaute(n, t);
  return (
    <li className="flex gap-3 py-3">
      {"matiere" in n ? (
        <PastilleMatiere nom={n.matiere} />
      ) : (
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-700 text-white">
          <Icone className="h-5 w-5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">
          {prenom && n.prenom ? `${n.prenom} · ` : ""}
          {titre}
          {nouveau ? (
            <span className="ml-2 inline-block rounded-full bg-indigo-700 px-2 py-0.5 text-xs font-semibold text-white">
              {t("Nouveau")}
            </span>
          ) : null}
        </p>
        {detail ? <p className="whitespace-pre-line break-words text-sm text-slate-700">{detail}</p> : null}
        <p className="text-sm text-slate-600 first-letter:uppercase">
          <time dateTime={n.le}>{quand(n.le, undefined, t)}</time>
        </p>
      </div>
    </li>
  );
}

/**
 * Notes, absences, bulletins, travail à faire et annonces, sans rien à cocher : afficher le fil suffit à le
 * marquer lu. Rien n'est affiché tant que l'école n'a rien publié.
 */
export function FilNouveautes({ lien }: { lien?: { href: string; texte: string } }) {
  const t = useT();
  const [fil, setFil] = useState<FilNouveautes | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let actif = true;
    fetchNouveautes()
      .then((lu) => {
        if (!actif) return;
        setFil(lu);
        // En cas d'échec, le fil reste « nouveau » à la prochaine visite : rien à signaler.
        marquerNouveautesLues(lu.maintenant).catch(() => undefined);
      })
      .catch(() => actif && setErreur(true));
    return () => {
      actif = false;
    };
  }, []);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        {t("Les nouveautés n’ont pas pu être chargées. Actualisez la page dans un instant.")}
      </p>
    );
  }
  if (!fil || fil.nouveautes.length === 0) return null;

  const { nouveautes, lu_le: luLe } = fil;
  const nouvelles = nouveautes.filter((n) => estNouveau(n, luLe)).length;
  const plusieurs = new Set(nouveautes.map((n) => n.eleve_id)).size > 1;
  // Toujours visibles : toutes les nouvelles, même au-delà des premières.
  const coupe = Math.max(VISIBLES, nouvelles);
  const lignes = (liste: Nouveaute[]) =>
    liste.map((n, i) => <Ligne key={`${n.type}-${n.eleve_id}-${n.le}-${i}`} n={n} nouveau={estNouveau(n, luLe)} prenom={plusieurs} />);

  return (
    <section className="rounded-3xl bg-sauge p-5 sm:p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-2xl font-bold">{t("Quoi de neuf à l’école")}</h2>
        {luLe ? (
          <p className="text-sm text-slate-700">
            {nouvelles ? t("{0} depuis la dernière visite", nouvelles) : t("Rien depuis la dernière visite")}
          </p>
        ) : null}
      </div>
      <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">{lignes(nouveautes.slice(0, coupe))}</ul>
      {nouveautes.length > coupe ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
            {t("Voir plus ancien ({0})", nouveautes.length - coupe)}
          </summary>
          <ul className="divide-y divide-slate-200 rounded-2xl bg-white px-4">{lignes(nouveautes.slice(coupe))}</ul>
        </details>
      ) : null}
      {lien ? (
        <Link
          className={`mt-4 w-full ${boutonPrincipal}`}
          href={lien.href}
        >
          {lien.texte}
        </Link>
      ) : null}
    </section>
  );
}
