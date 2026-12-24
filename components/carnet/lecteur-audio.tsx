"use client";

import { useEffect, useRef } from "react";
import { Pause, Play, SkipBack, SkipForward, Turtle, Volume2, X } from "lucide-react";

import type { Lecture } from "@/lib/audio/use-lecture";
import { useT } from "@/lib/langue/contexte";

/** Rien si l'appareil ne sait pas lire, ou si la lecture est déjà ouverte. */
export function BoutonEcouter({ lecture, className, sujet }: { lecture: Lecture; className: string; sujet: string }) {
  const t = useT();
  if (!lecture.disponible || lecture.position !== null || lecture.total === 0) return null;
  return (
    <button aria-label={t("Écouter {0}", sujet)} className={className} onClick={lecture.commencer} type="button">
      <Volume2 aria-hidden="true" className="h-4 w-4" />
      {t("Écouter")}
    </button>
  );
}

const touche =
  "grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-40 aria-pressed:bg-white aria-pressed:text-indigo-900";

/** Commandes toujours à portée du pouce, au-dessus du menu du téléphone. */
export function BarreLecture({ lecture }: { lecture: Lecture }) {
  const t = useT();
  const { actuel, position, total, enPause, lent, erreur } = lecture;
  const principal = useRef<HTMLButtonElement>(null);
  const ouverte = position !== null;
  // Le bouton « Écouter » vient de disparaître : le clavier continue ici.
  useEffect(() => {
    if (ouverte) principal.current?.focus({ preventScroll: true });
  }, [ouverte]);
  if (position === null) return null;
  return (
    <section
      aria-label={t("Lecture à voix haute")}
      className="sticky bottom-20 z-10 rounded-2xl bg-indigo-900 p-2 text-white shadow-lg lg:bottom-4"
    >
      {erreur ? (
        <p className="px-2 pb-2 pt-1 text-sm font-semibold" role="alert">
          {t(erreur)}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-1">
        <p className="min-w-0 flex-1 basis-32 truncate px-2 text-sm font-semibold">
          {actuel?.titre}
          <span className="ml-2 font-normal">
            {t("{0} sur {1}", position + 1, total)}
          </span>
        </p>
        <div aria-label={t("Commandes")} className="flex items-center gap-1" role="group">
          <button
            aria-label={t("Précédent")}
            className={touche}
            disabled={position === 0}
            onClick={() => lecture.aller(position - 1)}
            type="button"
          >
            <SkipBack aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            aria-label={enPause ? t("Reprendre") : t("Pause")}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-indigo-900 hover:bg-sauge focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            onClick={enPause ? lecture.reprendre : lecture.pause}
            ref={principal}
            type="button"
          >
            {enPause ? (
              <Play aria-hidden="true" className="h-5 w-5 fill-current" />
            ) : (
              <Pause aria-hidden="true" className="h-5 w-5 fill-current" />
            )}
          </button>
          <button
            aria-label={t("Suivant")}
            className={touche}
            disabled={position === total - 1}
            onClick={() => lecture.aller(position + 1)}
            type="button"
          >
            <SkipForward aria-hidden="true" className="h-5 w-5" />
          </button>
          <button
            aria-label={t("Lire lentement")}
            aria-pressed={lent}
            className={touche}
            onClick={lecture.changerVitesse}
            title={t("Lire lentement")}
            type="button"
          >
            <Turtle aria-hidden="true" className="h-5 w-5" />
          </button>
          <button aria-label={t("Arrêter la lecture")} className={touche} onClick={lecture.arreter} type="button">
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </div>
    </section>
  );
}

/** Suit l'élément lu, sauf si l'élève a fait défiler la page ailleurs. */
export function useSuivreLecture(cle: string | null) {
  const zone = useRef<HTMLDivElement>(null);
  const precedent = useRef<Element | null>(null);
  useEffect(() => {
    const element = cle ? (zone.current?.querySelector(`[data-lu="${CSS.escape(cle)}"]`) ?? null) : null;
    const avant = precedent.current?.getBoundingClientRect();
    precedent.current = element;
    if (!element || (avant && (avant.bottom < 0 || avant.top > window.innerHeight))) return;
    const doux = !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView?.({ block: "nearest", behavior: doux ? "smooth" : "auto" });
  }, [cle]);
  return zone;
}

/** Fond et repère de l'élément en cours de lecture. */
export const enLecture = (lu: boolean) => `scroll-mb-44 scroll-mt-28 ${lu ? "bg-sable" : "bg-white"}`;
