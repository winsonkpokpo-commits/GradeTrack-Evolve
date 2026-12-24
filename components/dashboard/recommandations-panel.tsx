"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Compass, TrendingDown } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonAction, boutonClair, boutonErreur } from "@/components/ui/boutons";
import { souscrireAuxMisesAJourNotes } from "@/lib/api/notes";
import { fetchRecommandations, type Recommandation } from "@/lib/api/recommandations";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const nombre = (t: Traducteur, valeur: number) => valeur.toLocaleString(t.locale, { maximumFractionDigits: 2 });
const place = (valeur: number) => `${(Math.max(0, Math.min(20, valeur)) / 20) * 100}%`;

/** De la moyenne d'aujourd'hui à la prochaine à atteindre. */
function Etape({ moyenne, cible, sombre }: { moyenne: number; cible: number | null; sombre: boolean }) {
  const t = useT();
  return (
    <div>
      <p className="flex items-center gap-2 font-titre text-3xl font-bold tabular-nums">
        <span className="sr-only">{t("Moyenne actuelle :")}{" "}</span>
        {nombre(t, moyenne)}
        {cible === null ? null : (
          <>
            <ArrowRight className={`h-5 w-5 shrink-0 ${sombre ? "text-indigo-200" : "text-slate-600"}`} aria-hidden="true" />
            <span className="sr-only">{t(", prochaine étape :")}{" "}</span>
            <span className={sombre ? "text-sauge-clair" : "text-emerald-800"}>{nombre(t, cible)}</span>
          </>
        )}
      </p>
      <div aria-hidden="true" className={`relative mt-2 h-2.5 overflow-hidden rounded-full ${sombre ? "bg-indigo-700" : "bg-indigo-100"}`}>
        {cible === null ? null : (
          <span className="absolute inset-y-0 left-0 rounded-full bg-sable" style={{ width: place(cible) }} />
        )}
        <span
          className={`absolute inset-y-0 left-0 rounded-full ${sombre ? "bg-sauge-clair" : "bg-indigo-900"}`}
          style={{ width: place(moyenne) }}
        />
      </div>
    </div>
  );
}

function Conseil({ conseil }: { conseil: Recommandation }) {
  const t = useT();
  const sombre = conseil.matiere_nom === null;
  const alerte = conseil.type === "alerte";
  return (
    <article
      className={`flex h-full flex-col gap-4 rounded-2xl p-5 ${sombre ? "bg-indigo-900 text-white" : alerte ? "bg-terre" : "bg-white"}`}
    >
      <header className="flex items-center gap-3">
        {conseil.matiere_nom ? (
          <PastilleMatiere nom={conseil.matiere_nom} />
        ) : (
          <Compass className="h-8 w-8 shrink-0 text-sauge-clair" aria-hidden="true" />
        )}
        <h3 className="min-w-0 flex-1 break-words text-lg font-bold leading-snug">{t(conseil.titre)}</h3>
        {alerte ? <TrendingDown className="h-6 w-6 shrink-0" aria-hidden="true" /> : null}
      </header>
      {conseil.moyenne === null ? null : (
        <Etape moyenne={conseil.moyenne} cible={conseil.cible} sombre={sombre} />
      )}
      <p className={`max-w-prose text-pretty ${sombre ? "text-indigo-50" : "text-slate-800"}`}>{t(conseil.contenu)}</p>
      <Link href={conseil.action.lien} className={`mt-auto self-start ${sombre ? boutonClair : boutonAction}`}>
        {t(conseil.action.texte)}
        <span className="sr-only">{conseil.matiere_nom ? `, ${t(conseil.matiere_nom)}` : ""}</span>
      </Link>
    </article>
  );
}

/** Ce que l'élève peut faire pour s'améliorer, quel que soit son niveau. Se met à jour avec ses notes. */
export function RecommandationsPanel() {
  const t = useT();
  const [conseils, setConseils] = useState<Recommandation[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      // Une API pas encore à jour renvoie d'anciens conseils, sans action : on les laisse de côté.
      setConseils((await fetchRecommandations()).filter((c) => c.action));
    } catch (cause: unknown) {
      setErreur(cause instanceof Error ? cause.message : t("Vos conseils n’ont pas pu être chargés."));
    }
  }, [t]);

  useEffect(() => {
    void charger();
    return souscrireAuxMisesAJourNotes(() => void charger());
  }, [charger]);

  if (conseils?.length === 0 && !erreur) return null;

  return (
    <section
      aria-labelledby="conseils-titre"
      aria-busy={conseils === null && !erreur}
      className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
    >
      <h2 id="conseils-titre" className="text-2xl font-bold">
        {t("Pour progresser")}
      </h2>
      {erreur ? (
        <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-800">{t(erreur)}</p>
          <button type="button" onClick={() => void charger()} className={`mt-3 ${boutonErreur}`}>
            {t("Réessayer")}
          </button>
        </div>
      ) : null}
      {conseils === null && !erreur ? (
        <div className="mt-4">
          <p role="status" className="text-slate-700">
            {t("Chargement de vos conseils…")}
          </p>
          <div className="mt-3 h-48 rounded-2xl bg-white" />
        </div>
      ) : null}
      {conseils?.length ? (
        <ul className={`mt-4 grid gap-3 ${conseils.length > 1 ? "md:grid-cols-2" : ""}`}>
          {conseils.map((conseil) => (
            <li key={conseil.id} className="md:[&:first-child:nth-last-child(odd):not(:only-child)]:col-span-2">
              <Conseil conseil={conseil} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
