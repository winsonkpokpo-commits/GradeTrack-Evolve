"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Star } from "lucide-react";

import { BILANS, NIVEAUX, Pastille, Question } from "@/components/carnet/exercices-panel";
import { annoncerTravailFait } from "@/components/school/a-faire";
import { APPARENCE_NIVEAU } from "@/components/school/niveaux-exercice";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne, TexteRiche } from "@/components/ui/texte-riche";
import {
  fetchMesExercices,
  NIVEAUX_EXERCICE,
  noterMonExercice,
  ouvrirExercice,
  type Bilans,
  type MonExercice,
  type MonExerciceOuvert,
  type NiveauExercice,
} from "@/lib/api/exercices-classe";
import type { BilanExercice } from "@/lib/api/etude";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Exercices envoyés par les professeurs : l'élève choisit sa version, la fait sur une feuille, puis dit où il en est. */
export function MesExercices() {
  const t = useT();
  const [exercices, setExercices] = useState<MonExercice[]>([]);
  const [ouvert, setOuvert] = useState<MonExerciceOuvert | null>(null);
  const [ouverture, setOuverture] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchMesExercices()
      .then((liste) => actif && setExercices(liste))
      .catch(() => actif && setErreur(t("Les exercices n’ont pas pu être chargés. Actualisez la page dans un instant.")));
    return () => {
      actif = false;
    };
  }, [t]);

  async function ouvrir(id: string) {
    setErreur(null);
    setOuverture(id);
    try {
      setOuvert(await ouvrirExercice(id));
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setOuverture(null);
    }
  }

  const alerte = erreur ? (
    <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" role="alert">
      {t(erreur)}</p>
  ) : null;
  if (exercices.length === 0) return alerte;

  return (
    <section aria-labelledby="titre-mes-exercices" className="space-y-4 rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <h2 className="scroll-mt-28 text-2xl font-bold" id="titre-mes-exercices">{t("Exercices des professeurs")}</h2>
      {alerte}
      {ouvert ? (
        <Exercice
          exercice={ouvert}
          key={ouvert.id}
          onBilans={(bilans) => {
            setOuvert({ ...ouvert, bilans });
            setExercices((l) => l.map((x) => (x.id === ouvert.id ? { ...x, bilans } : x)));
          }}
          onRetour={() => setOuvert(null)}
        />
      ) : (
        <ul className="grid gap-3 sm:has-[li+li]:grid-cols-2">
          {exercices.map((x) => {
            const faits = NIVEAUX_EXERCICE.filter((n) => x.bilans[n]);
            return (
              <li className="flex flex-col gap-3 rounded-2xl bg-white p-3.5" key={x.id}>
                <div className="flex items-start gap-3">
                  <PastilleMatiere nom={x.matiere} />
                  <p className="min-w-0 break-words text-sm">
                    <span className="block text-base font-semibold text-slate-900"><TexteEnLigne texte={x.titre} /></span>
                    <span className="text-slate-700">{t(x.matiere)}</span>
                  </p>
                </div>
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-slate-900">
                    {faits.length ? t("{0} niveau{1} sur 3", faits.length, faits.length > 1 ? "x" : "") : t("Nouvel exercice")}
                  </p>
                  <button
                    aria-label={`${faits.length ? t("Continuer") : t("Commencer")} ${x.titre}`}
                    className={faits.length ? boutonNeutre : boutonPrincipal}
                    disabled={ouverture !== null}
                    onClick={() => void ouvrir(x.id)}
                    type="button"
                  >
                    {faits.length ? t("Continuer") : t("Commencer")}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Exercice({
  exercice,
  onBilans,
  onRetour,
}: {
  exercice: MonExerciceOuvert;
  onBilans: (bilans: Bilans) => void;
  onRetour: () => void;
}) {
  const t = useT();
  const [niveau, setNiveau] = useState<NiveauExercice | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), [niveau]);

  async function noter(bilan: BilanExercice) {
    if (!niveau) return;
    setEnvoi(true);
    setErreur(null);
    try {
      await noterMonExercice(exercice.id, niveau, bilan);
      onBilans({ ...exercice.bilans, [niveau]: bilan });
      annoncerTravailFait();
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  const entete = (
    <h3 className="break-words text-2xl font-bold outline-none" ref={titre} tabIndex={-1}>
      <TexteEnLigne texte={exercice.titre} />
    </h3>
  );

  if (!niveau) {
    return (
      <div className="space-y-4">
        <button className={boutonNeutre} onClick={onRetour} type="button">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t("Tous les exercices")}
        </button>
        {entete}
        <p>{t("Le même exercice, avec plus ou moins d’aide. Choisissez votre niveau, vous pourrez en changer.")}</p>
        <ul className="grid gap-3 sm:grid-cols-3">
          {NIVEAUX_EXERCICE.map((n) => {
            const { icone: Icone, fond, resume } = APPARENCE_NIVEAU[n];
            const bilan = exercice.bilans[n];
            return (
              <li key={n}>
                <button
                  className={`flex h-full w-full flex-col items-start gap-2 rounded-2xl border-2 p-4 text-left text-indigo-900 hover:border-indigo-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${fond} ${n === exercice.conseil ? "border-indigo-900" : "border-transparent"}`}
                  onClick={() => setNiveau(n)}
                  type="button"
                >
                  <Icone aria-hidden="true" className="h-8 w-8" />
                  <span className="text-lg font-bold">{t(NIVEAUX[n])}</span>
                  <span className="text-sm">{t(resume)}</span>
                  {n === exercice.conseil ? (
                    <span className="mt-auto inline-flex items-center gap-1.5 rounded-lg bg-indigo-900 px-2.5 py-1 text-sm font-semibold text-white">
                      <Star aria-hidden="true" className="h-4 w-4" />
                      {t("Conseillé pour vous")}
                    </span>
                  ) : null}
                  {bilan ? <Pastille etat={{ ...BILANS[bilan], fond: "bg-white" }} /> : null}
                </button>
              </li>
            );
          })}
        </ul>
        {exercice.raison ? <p className="text-sm text-slate-700">{t(exercice.raison)}</p> : null}
      </div>
    );
  }

  const version = exercice.niveaux[niveau];
  const bilan = exercice.bilans[niveau];
  const rang = NIVEAUX_EXERCICE.indexOf(niveau);
  // Réussi : un cran au-dessus. À refaire : un cran en dessous, pour reprendre appui.
  const suite = bilan ? NIVEAUX_EXERCICE[bilan === "reussi" ? rang + 1 : rang - 1] : undefined;
  return (
    <div className="space-y-4">
      <button className={boutonNeutre} onClick={() => setNiveau(null)} type="button">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        {t("Changer de niveau")}
      </button>
      <div className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        {entete}
        <p className="mt-1 font-semibold text-indigo-100">{t(NIVEAUX[niveau])}</p>
        <div className="mt-3 max-w-prose text-lg leading-8"><TexteRiche texte={version.enonce} /></div>
        <p className="mt-4 text-indigo-100">{t("Prenez une feuille et cherchez d’abord sans indice.")}</p>
      </div>
      {/* Changer de niveau referme les indices et les corrigés. */}
      <ol className="space-y-4 [&>li]:bg-white" key={niveau}>
        {version.questions.map((question, n) => (
          <Question key={n} numero={n + 1} question={question} />
        ))}
      </ol>
      <div className="rounded-3xl bg-white p-5">
        <h4 className="text-xl font-bold">{t("J’ai fini")}</h4>
        <p className="mt-1">{t("Comparez votre feuille au corrigé, puis dites où vous en êtes. Votre professeur le voit ; cela ne compte pas dans la moyenne.")}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {(["reussi", "a_refaire"] as const).map((choix) => {
            const { icone: Icone, libelle } = BILANS[choix];
            return (
              <button
                aria-pressed={bilan === choix}
                className={`${boutonNeutre} aria-pressed:border-indigo-900 aria-pressed:bg-indigo-900 aria-pressed:text-white`}
                disabled={envoi}
                key={choix}
                onClick={() => void noter(choix)}
                type="button"
              >
                <Icone aria-hidden="true" className="h-4 w-4" />
                {t(libelle)}</button>
            );
          })}
        </div>
        <div aria-live="polite" className="mt-4 empty:hidden">
          {suite ? (
            <button className={boutonPrincipal} onClick={() => setNiveau(suite)} type="button">
              {t("Essayer aussi : {0}", t(NIVEAUX[suite]))}
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </button>
          ) : null}
        </div>
        {erreur ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {t(erreur)}</p>
        ) : null}
      </div>
    </div>
  );
}
