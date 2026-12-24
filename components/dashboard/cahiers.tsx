"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Layers, NotebookPen, Target, X } from "lucide-react";

import { SuiviMatiere } from "@/components/dashboard/maitrise-panel";
import { styleMatiere } from "@/components/school/pastille-matiere";
import { boutonAction } from "@/components/ui/boutons";
import { fetchMaitrise, formaterNote, type MaitriseMatiere } from "@/lib/api/maitrise";
import type { NoteDetail } from "@/lib/api/notes";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

export type LigneNotes = {
  matiere: { id: string; nom: string };
  notes: NoteDetail[];
  moyenne: number | null;
};

type Cahier = LigneNotes & { suivi: MaitriseMatiere | null };

const jourFr = parLocale((locale) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long" }));

/** Une carte par matière, avec sa photo et sa moyenne ; le détail à l'ouverture. */
export function Cahiers({ lignes, notes }: { lignes: LigneNotes[]; notes?: NoteDetail[] }) {
  const t = useT();
  const [suivis, setSuivis] = useState<MaitriseMatiere[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);

  const charger = useCallback(async () => {
    try {
      setSuivis(await fetchMaitrise());
      setErreur(null);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : t("Objectifs et fiches indisponibles."));
    }
  }, [t]);

  // Une note ajoutée change la note à viser.
  useEffect(() => {
    void charger();
  }, [charger, notes]);

  const connues = new Set(lignes.map((l) => l.matiere.id));
  const cahiers: Cahier[] = [
    ...lignes.map((l) => ({ ...l, suivi: suivis?.find((s) => s.matiere_id === l.matiere.id) ?? null })),
    ...(suivis ?? [])
      .filter((s) => !connues.has(s.matiere_id))
      .map((s) => ({ matiere: { id: s.matiere_id, nom: s.matiere_nom }, notes: [], moyenne: null, suivi: s })),
  ];
  const choisi = cahiers.find((c) => c.matiere.id === ouvert);

  return (
    <section aria-labelledby="cahiers-titre">
      <h2 id="cahiers-titre" className="text-4xl font-bold sm:text-5xl">
        {t("Mes matières")}
      </h2>
      {cahiers.length ? (
        <p className="mt-2 text-slate-700">{t("Ouvrez une matière : vos notes, votre objectif et vos fiches y sont.")}</p>
      ) : null}
      {erreur ? (
        <p role="alert" className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          {t(erreur)}</p>
      ) : null}
      {cahiers.length ? (
        <ul aria-label={t("Matières")} className="mt-6 grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-3">
          {cahiers.map((c) => (
            <li key={c.matiere.id}>
              <Couverture cahier={c} onOuvrir={() => setOuvert(c.matiere.id)} />
            </li>
          ))}
        </ul>
      ) : suivis ? (
        <div className="mt-2 text-sm text-slate-700">
          <p>{t("Une matière apparaît dès votre première note, ou votre premier carnet lié à une matière.")}</p>
          <Link className={`mt-3 ${boutonAction}`} href="/dashboard/carnets">
            <NotebookPen aria-hidden="true" className="h-4 w-4" />
            {t("Créer un carnet")}
          </Link>
        </div>
      ) : null}
      {choisi ? (
        <CahierOuvert cahier={choisi} key={choisi.matiere.id} onChange={charger} onFermer={() => setOuvert(null)} />
      ) : null}
    </section>
  );
}

function Couverture({ cahier: { matiere, notes, moyenne, suivi }, onOuvrir }: { cahier: Cahier; onOuvrir: () => void }) {
  const t = useT();
  const { icone: Icone, plein, doux, photo } = styleMatiere(matiere.nom);
  const faible = moyenne !== null && moyenne < 10;
  return (
    <button
      type="button"
      onClick={onOuvrir}
      className={`grid h-full min-h-32 w-full grid-cols-[6rem_minmax(0,1fr)] overflow-hidden rounded-3xl text-left transition-transform duration-200 hover:-translate-y-1 focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-indigo-700 motion-reduce:transition-none sm:grid-cols-[7.5rem_minmax(0,1fr)] ${doux}`}
    >
      <span aria-hidden="true" className={`relative grid place-items-center text-white ${plein}`}>
        {photo ? (
          <Image alt="" className="object-cover" fill sizes="240px" src={`/photos/${photo}.webp`} />
        ) : (
          <Icone className="h-10 w-10" />
        )}
      </span>{" "}
      <span className="flex flex-col justify-center gap-2.5 p-4">
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0 break-words font-bold leading-snug">{t(matiere.nom)}</span>{" "}
          {moyenne === null ? null : (
            <span className={`shrink-0 font-titre text-2xl font-bold leading-none tabular-nums ${faible ? "text-rose-700" : ""}`}>
              {formaterNote(moyenne, t.locale)}
              <span className="font-sans text-sm font-medium text-slate-700">/20</span>
            </span>
          )}
        </span>{" "}
        {moyenne === null ? null : (
          <span aria-hidden="true" className="block h-2 overflow-hidden rounded-full bg-white">
            <span className={`block h-full rounded-full ${plein}`} style={{ width: `${Math.min(100, moyenne * 5)}%` }} />
          </span>
        )}
        <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm font-medium text-slate-800">
          {moyenne === null ? (
            <span>{suivi?.moyenne != null ? t("Pas de note sur cette période") : t("Pas encore de note")}</span>
          ) : faible ? (
            <span className="font-bold text-rose-700">{t("Sous la moyenne")}</span>
          ) : (
            <span>
              {t("{0} note{1}", notes.length, notes.length > 1 ? "s" : "")}
            </span>
          )}{" "}
          {suivi?.fiches_a_reviser ? (
            <span className="flex items-center gap-1.5 font-bold">
              <Layers aria-hidden="true" className="h-4 w-4 shrink-0" />
              {t("{0} à réviser", suivi.fiches_a_reviser)}
            </span>
          ) : null}{" "}
          {suivi?.objectif != null ? (
            <span className="flex items-center gap-1.5">
              {suivi.objectif_atteint ? (
                <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
              ) : (
                <Target aria-hidden="true" className="h-4 w-4 shrink-0" />
              )}
              {t("Objectif {0}{1}", formaterNote(suivi.objectif, t.locale), suivi.objectif_atteint ? t(" atteint") : "")}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}

function CahierOuvert({
  cahier: { matiere, notes, moyenne, suivi },
  onChange,
  onFermer,
}: {
  cahier: Cahier;
  onChange: () => Promise<void>;
  onFermer: () => void;
}) {
  const t = useT();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [annonce, setAnnonce] = useState("");
  const { icone: Icone, plein } = styleMatiere(matiere.nom);

  useEffect(() => {
    const element = dialogue.current;
    if (element && !element.open) element.showModal();
  }, []);

  return (
    <dialog
      ref={dialogue}
      aria-labelledby="cahier-ouvert-titre"
      className="modern-dialog cahier-ouvert my-0 ml-auto mr-0 h-dvh max-h-none w-full max-w-md overflow-y-auto bg-white p-0 text-slate-900 shadow-2xl"
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      onClose={onFermer}
    >
      <div className="min-h-full">
        <header className={`sticky top-0 z-10 flex items-center gap-3 p-4 text-white ${plein}`}>
          <Icone aria-hidden="true" className="h-7 w-7 shrink-0" />
          <div className="min-w-0 flex-1">
            <h2 id="cahier-ouvert-titre" className="break-words text-lg font-bold leading-tight">
              {t(matiere.nom)}
            </h2>
            <p className="text-sm">
              {moyenne === null ? t("Pas encore de note") : t("Moyenne {0}/20", formaterNote(moyenne, t.locale))}
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogue.current?.close()}
            aria-label={t("Fermer la matière")}
            className="grid h-11 w-11 shrink-0 place-items-center rounded-xl hover:bg-black/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </header>
        <p className="sr-only" role="status">
          {t(annonce)}</p>
        <div className="space-y-8 p-5">
          {suivi ? (
            <SuiviMatiere
              ligne={suivi}
              onChange={async (message) => {
                await onChange();
                setAnnonce(message);
              }}
            />
          ) : null}
          {notes.length ? (
            <section aria-labelledby="cahier-notes">
              <h3 id="cahier-notes" className="font-bold">
                {t("Mes notes")}
              </h3>
              <ul className="mt-2 divide-y divide-slate-200 border-y border-slate-200">
                {[...notes]
                  .sort((a, b) => b.dateEvaluation.localeCompare(a.dateEvaluation))
                  .map((note) => (
                    <li key={note.id} className="flex items-start justify-between gap-4 py-3">
                      <div className="min-w-0 text-sm">
                        <p className="break-words font-semibold first-letter:uppercase">{t(note.typeEvaluation)}</p>
                        <p className="text-slate-700">
                          {t("{0}, coefficient {1}", jourFr(t).format(new Date(`${note.dateEvaluation}T12:00:00`)), formaterNote(note.coefficient, t.locale))}
                        </p>
                        {note.commentaire ? <p className="mt-1 break-words text-slate-700">{note.commentaire}</p> : null}
                      </div>
                      <p className={`shrink-0 text-lg font-bold tabular-nums ${note.valeur < 10 ? "text-rose-700" : ""}`}>
                        {formaterNote(note.valeur, t.locale)}
                        <span className="text-sm font-medium text-slate-600">/20</span>
                      </p>
                    </li>
                  ))}
              </ul>
              <Link className={`mt-4 w-full ${boutonAction}`} href="/dashboard/notes">
                {t("Ouvrir toutes mes notes")}
              </Link>
            </section>
          ) : null}
        </div>
      </div>
    </dialog>
  );
}
