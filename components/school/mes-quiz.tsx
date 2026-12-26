"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronRight, Trophy, XCircle } from "lucide-react";

import { annoncerTravailFait } from "@/components/school/a-faire";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { fetchMesQuiz, ouvrirQuiz, rendreQuiz, type Copie, type MonQuiz } from "@/lib/api/quiz-classe";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const principal =
  "inline-flex min-h-11 items-center gap-1 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const secondaire =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Quiz envoyés par les professeurs. L'élève y répond ici ; son parent voit seulement le score. */
export function MesQuiz({ eleveId }: { eleveId?: string }) {
  const t = useT();
  const [quiz, setQuiz] = useState<MonQuiz[]>([]);
  const [copie, setCopie] = useState<Copie | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouverture, setOuverture] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    fetchMesQuiz(eleveId)
      .then((liste) => actif && setQuiz(liste))
      .catch(() => actif && setErreur(t("Les quiz n’ont pas pu être chargés. Actualisez la page dans un instant.")));
    return () => {
      actif = false;
    };
  }, [eleveId, t]);

  async function ouvrir(id: string) {
    setErreur(null);
    setOuverture(id);
    try {
      setCopie(await ouvrirQuiz(id));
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
  if (quiz.length === 0) return alerte;

  return (
    <section aria-labelledby="titre-mes-quiz" className="space-y-4 rounded-3xl bg-sable p-5 sm:p-7">
      <h2 className="scroll-mt-28 text-2xl font-bold" id="titre-mes-quiz">{t("Quiz des professeurs")}</h2>
      {alerte}
      {copie ? (
        copie.bonnes === null ? (
          <Passage
            copie={copie}
            key={copie.id}
            onQuitter={() => setCopie(null)}
            onRendu={(rendue) => {
              setCopie(rendue);
              annoncerTravailFait();
              setQuiz((l) => l.map((q) => (q.id === rendue.id ? { ...q, bonnes: rendue.bonnes } : q)));
            }}
          />
        ) : (
          <Correction copie={copie} onFermer={() => setCopie(null)} />
        )
      ) : (
        <ul className="grid gap-3 sm:has-[li+li]:grid-cols-2">
          {quiz.map((q) => (
            <li className="flex flex-col gap-3 rounded-2xl bg-white p-3.5" key={q.id}>
              <div className="flex items-start gap-3">
                <PastilleMatiere nom={q.matiere} />
                <p className="min-w-0 break-words text-sm">
                  <span className="block font-semibold text-slate-900">{q.titre}</span>
                  <span className="text-slate-700">
                    {t("{0}, {1} question{2}", t(q.matiere), q.nb_questions, q.nb_questions > 1 ? "s" : "")}
                  </span>
                </p>
              </div>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-slate-900">
                  {q.bonnes === null ? (eleveId ? t("Pas encore fait") : t("Nouveau quiz")) : t("{0} sur {1}", q.bonnes, q.nb_questions)}
                </p>
                {eleveId ? null : (
                  <button
                    aria-label={`${q.bonnes === null ? t("Commencer") : t("Revoir")} ${q.titre}`}
                    className={q.bonnes === null ? principal : secondaire}
                    disabled={ouverture !== null}
                    onClick={() => void ouvrir(q.id)}
                    type="button"
                  >
                    {q.bonnes === null ? t("Commencer") : t("Revoir")}
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Une question à la fois, un toucher pour répondre. Rien n'est envoyé avant la fin. */
function Passage({
  copie,
  onRendu,
  onQuitter,
}: {
  copie: Copie;
  onRendu: (copie: Copie) => void;
  onQuitter: () => void;
}) {
  const t = useT();
  const [numero, setNumero] = useState(0);
  const [reponses, setReponses] = useState<Record<string, number>>({});
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const question = copie.questions[numero];
  const derniere = numero === copie.questions.length - 1;
  const oubliees = copie.questions.length - Object.keys(reponses).length;

  useEffect(() => titre.current?.focus(), [numero]);

  async function rendre() {
    if (oubliees && !window.confirm(t("{0} question{1} sans réponse. Rendre quand même ?", oubliees, oubliees > 1 ? "s" : ""))) return;
    setEnvoi(true);
    setErreur(null);
    try {
      onRendu(
        await rendreQuiz(
          copie.id,
          Object.entries(reponses).map(([question_id, choix]) => ({ question_id, choix })),
        ),
      );
    } catch (cause) {
      // Les réponses restent à l'écran : rien à refaire après une coupure.
      setErreur(message(t, cause));
      setEnvoi(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <label className="block text-sm font-semibold text-slate-900">
        {t("{0} : question {1} sur {2}", copie.titre, numero + 1, copie.questions.length)}
        <progress className="mt-2 block w-full" max={copie.questions.length} value={numero + 1} />
      </label>
      <h3 className="text-xl font-semibold text-slate-900 focus:outline-none" id="quiz-question" ref={titre} tabIndex={-1}>
        <TexteEnLigne texte={question.enonce} />
      </h3>
      <div aria-labelledby="quiz-question" className="grid gap-3 sm:grid-cols-2" role="group">
        {question.choix.map((c, i) => (
          <button
            aria-pressed={reponses[question.id] === i + 1}
            className="flex min-h-16 items-center gap-3 rounded-2xl border-2 border-slate-300 bg-white p-3 text-left text-base font-medium text-slate-900 hover:border-slate-500 aria-pressed:border-indigo-700 aria-pressed:bg-indigo-50"
            key={i}
            onClick={() => setReponses((r) => ({ ...r, [question.id]: i + 1 }))}
            type="button"
          >
            <Lettre choisie={reponses[question.id] === i + 1} n={i} />
            <span className="min-w-0"><TexteEnLigne texte={c} /></span>
          </button>
        ))}
      </div>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : null}
      <div className="flex flex-wrap justify-between gap-2">
        <button className={secondaire} disabled={envoi} onClick={numero ? () => setNumero(numero - 1) : onQuitter} type="button">
          {numero ? t("Précédente") : t("Plus tard")}
        </button>
        {derniere ? (
          <button className={principal} disabled={envoi} onClick={() => void rendre()} type="button">
            {envoi ? t("Envoi…") : t("Voir mon résultat")}
          </button>
        ) : (
          <button className={principal} onClick={() => setNumero(numero + 1)} type="button">
            {t("Suivante")}
            <ChevronRight aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>
      <p className="text-sm text-slate-700">
        {t("On répond une seule fois. Votre professeur voit votre résultat, mais il ne compte pas dans la moyenne.")}
      </p>
    </div>
  );
}

function Lettre({ n, choisie }: { n: number; choisie: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-bold ${choisie ? "bg-indigo-700 text-white" : "bg-slate-200 text-slate-900"}`}
    >
      {"ABCDE"[n]}
    </span>
  );
}

function Correction({ copie, onFermer }: { copie: Copie; onFermer: () => void }) {
  const t = useT();
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), []);
  const total = copie.questions.length;
  const bonnes = copie.bonnes ?? 0;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 rounded-2xl bg-indigo-50 p-4">
        <Trophy aria-hidden="true" className="h-10 w-10 shrink-0 text-indigo-700" />
        <div>
          <h3 className="text-2xl font-bold text-slate-900 focus:outline-none" ref={titre} tabIndex={-1}>
            {t("{0} sur {1}", bonnes, total)}
          </h3>
          <p className="text-sm text-slate-800">
            {bonnes === total ? t("Tout est juste, bravo !") : bonnes * 2 >= total ? t("Bien ! Regardez ce qui reste à revoir.") : t("Relisez les explications, puis le cours.")}
          </p>
        </div>
      </div>
      <ol className="space-y-3">
        {copie.questions.map((q) => {
          const juste = q.reponse === q.bonne;
          const Icone = juste ? CheckCircle2 : XCircle;
          return (
            <li className={`flex gap-3 rounded-xl border-l-4 p-3 text-sm ${juste ? "border-emerald-700 bg-emerald-50" : "border-red-800 bg-red-50"}`} key={q.id}>
              <Icone aria-hidden="true" className={`h-6 w-6 shrink-0 ${juste ? "text-emerald-700" : "text-red-800"}`} />
              <div className="min-w-0 space-y-1 break-words text-slate-900">
                <p className="font-semibold"><TexteEnLigne texte={q.enonce} /></p>
                {juste ? null : (
                  <p>{t("Votre réponse, fausse :")}{" "}<TexteEnLigne texte={q.reponse ? q.choix[q.reponse - 1] : t("aucune")} /></p>
                )}
                <p>
                  {juste ? t("Juste") : t("Bonne réponse")} : <strong><TexteEnLigne texte={q.bonne ? q.choix[q.bonne - 1] : ""} /></strong>
                </p>
                {q.explication ? <p className="text-slate-800"><TexteEnLigne texte={q.explication} /></p> : null}
              </div>
            </li>
          );
        })}
      </ol>
      <button className={secondaire} onClick={onFermer} type="button">
        {t("Retour aux quiz")}
      </button>
    </div>
  );
}
