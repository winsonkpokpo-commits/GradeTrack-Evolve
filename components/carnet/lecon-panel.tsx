"use client";

import { useEffect, useRef, useState } from "react";
import { Footprints, Play, RotateCcw, Trophy } from "lucide-react";

import { PasAPas } from "@/components/school/pas-a-pas";
import { boutonClair, boutonPrincipal, petitNeutre } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import type { LeconCours } from "@/lib/api/etude";
import { useT } from "@/lib/langue/contexte";

/** Un cours découpé en petites étapes : lire une idée, répondre, savoir tout de suite. */
export function LeconPanel({
  titre,
  lecon,
  occupe,
  onPreparer,
  onFaite,
}: {
  titre: string;
  lecon: LeconCours | undefined;
  occupe: boolean;
  onPreparer: () => void;
  /** Garde le résultat ; rejette si l'enregistrement échoue. */
  onFaite: (bonnes: number) => Promise<void>;
}) {
  const t = useT();
  const [enCours, setEnCours] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const annonce = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (score !== null) annonce.current?.focus();
  }, [score]);

  if (!lecon) {
    return (
      <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="break-words text-2xl font-bold">{titre}</h2>
        <p className="mt-2 max-w-prose">
          {t("Eureka découpe ce cours en petites étapes : une idée, un exemple, une question. Vous savez tout de suite si c’est juste.")}
        </p>
        <button className={`mt-4 ${boutonPrincipal}`} disabled={occupe} onClick={onPreparer} type="button">
          <Footprints aria-hidden="true" className="h-4 w-4" />
          {occupe ? t("Préparation en cours…") : t("Préparer la leçon")}
        </button>
      </section>
    );
  }

  const nombre = lecon.etapes.length;

  if (enCours) {
    return (
      <section aria-labelledby="titre-lecon" className="space-y-4 rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="break-words text-2xl font-bold" id="titre-lecon">{titre}</h2>
        <PasAPas
          envoi={envoi}
          etapes={lecon.etapes.map((e, n) => ({ ...e, question_id: String(n) }))}
          onFini={(premiers) => {
            const bonnes = premiers.filter((p, n) => p.choix === lecon.etapes[n].bonne).length;
            setEnvoi(true);
            setErreur(null);
            onFaite(bonnes)
              .then(() => {
                setEnCours(false);
                setScore(bonnes);
              })
              // Les réponses restent à l'écran : rien à refaire après une coupure.
              .catch((cause) => setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.")))
              .finally(() => setEnvoi(false));
          }}
          onQuitter={() => {
            setErreur(null);
            setEnCours(false);
          }}
        />
        {erreur ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            {t(erreur)}</p>
        ) : null}
      </section>
    );
  }

  const faite = lecon.bonnes !== null;
  return (
    <>
      {score !== null ? (
        <p className="flex items-center gap-3 rounded-3xl bg-sable p-5 text-lg font-bold text-indigo-900 outline-none" ref={annonce} tabIndex={-1}>
          <Trophy aria-hidden="true" className="h-8 w-8 shrink-0" />
          {t("Leçon terminée : {0} sur {1} du premier coup.", score, nombre)}
        </p>
      ) : null}
      <section aria-labelledby="titre-lecon" className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <h2 className="break-words text-2xl font-bold" id="titre-lecon">{titre}</h2>
        <p className="mt-1 text-indigo-50">
          {faite && score === null
            ? t("Déjà faite : {0} sur {1} du premier coup.", lecon.bonnes, nombre)
            : t("{0} petites étapes, à votre rythme.", nombre)}
        </p>
        <button
          className={`mt-4 ${boutonClair}`}
          onClick={() => {
            setScore(null);
            setEnCours(true);
          }}
          type="button"
        >
          {faite ? <RotateCcw aria-hidden="true" className="h-4 w-4" /> : <Play aria-hidden="true" className="h-4 w-4" />}
          {faite ? t("Refaire la leçon") : t("Commencer la leçon")}
        </button>
        {lecon.partiel ? (
          <p className="mt-3 text-sm text-indigo-100">
            {t("Ce cours est long : Eureka en a lu des extraits, répartis du début à la fin.")}
          </p>
        ) : null}
      </section>
      <ol aria-label={t("Étapes de la leçon")} className="grid gap-2 sm:grid-cols-2">
        {lecon.etapes.map((etape, n) => (
          <li className="flex items-center gap-3 rounded-2xl bg-sauge p-3 font-semibold text-indigo-900" key={n}>
            <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white font-bold">{n + 1}</span>
            <span className="min-w-0 break-words"><TexteEnLigne texte={etape.titre} /></span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <p>{t("Eureka est une IA et peut se tromper : votre cours fait foi.")}</p>
        <button className={petitNeutre} disabled={occupe} onClick={onPreparer} type="button">
          {t("Préparer une autre leçon")}
        </button>
      </div>
    </>
  );
}
