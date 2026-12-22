"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Trash2, XCircle } from "lucide-react";

import {
  corrigerQuiz,
  creerQuestion,
  fetchQuestions,
  fetchQuiz,
  fetchTentatives,
  supprimerQuestion,
  type Question,
  type QuestionQuiz,
  type ResultatQuiz,
  type Tentative,
  type TypeQuestion,
} from "@/lib/api/etude";

const champ =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const LIBELLES_TYPE: Record<TypeQuestion, string> = {
  qcm: "QCM",
  vrai_faux: "Vrai ou faux",
  reponse_courte: "Réponse courte",
};

function BadgeIa() {
  return (
    <span className="ml-2 rounded-full bg-indigo-50 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-indigo-700" title="Créée par l’IA à partir de vos sources">
      IA
    </span>
  );
}

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

function NouvelleQuestion({ carnetId, onAjout }: { carnetId: string; onAjout: (question: Question) => void }) {
  const [type, setType] = useState<TypeQuestion>("qcm");
  const [enonce, setEnonce] = useState("");
  const [choix, setChoix] = useState(["", "", "", ""]);
  const [bonChoix, setBonChoix] = useState(0);
  const [vraiFaux, setVraiFaux] = useState<"vrai" | "faux">("vrai");
  const [reponses, setReponses] = useState("");
  const [explication, setExplication] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function envoyer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    let choixEnvoyes: string[] = [];
    let acceptees: string[];
    if (type === "qcm") {
      const remplis = choix.map((c, index) => ({ texte: c.trim(), index })).filter((c) => c.texte);
      const bon = remplis.find((c) => c.index === bonChoix);
      if (remplis.length < 2 || !bon) {
        setErreur("Écrivez au moins deux choix et cochez la bonne réponse.");
        return;
      }
      choixEnvoyes = remplis.map((c) => c.texte);
      acceptees = [bon.texte];
    } else if (type === "vrai_faux") {
      acceptees = [vraiFaux];
    } else {
      acceptees = reponses
        .split("\n")
        .map((r) => r.trim())
        .filter(Boolean);
      if (acceptees.length === 0) {
        setErreur("Indiquez au moins une réponse acceptée.");
        return;
      }
    }
    setEnvoi(true);
    try {
      const question = await creerQuestion(carnetId, {
        type,
        enonce: enonce.trim(),
        choix: choixEnvoyes,
        reponses_acceptees: acceptees,
        explication: explication.trim() || null,
      });
      onAjout(question);
      setEnonce("");
      setChoix(["", "", "", ""]);
      setBonChoix(0);
      setReponses("");
      setExplication("");
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form
      aria-labelledby="titre-nouvelle-question"
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
      onSubmit={(event) => void envoyer(event)}
    >
      <h2 className="text-base font-semibold text-slate-900" id="titre-nouvelle-question">
        Nouvelle question
      </h2>
      <fieldset className="mt-3 flex flex-wrap gap-2">
        <legend className="sr-only">Type de question</legend>
        {(Object.keys(LIBELLES_TYPE) as TypeQuestion[]).map((valeur) => (
          <label
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              type === valeur ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-600"
            }`}
            key={valeur}
          >
            <input
              checked={type === valeur}
              className="sr-only"
              name="type-question"
              onChange={() => setType(valeur)}
              type="radio"
              value={valeur}
            />
            {LIBELLES_TYPE[valeur]}
          </label>
        ))}
      </fieldset>
      <label className="mt-3 grid gap-1.5 text-xs font-semibold text-slate-700">
        <span>Énoncé</span>
        <textarea
          className={`${champ} min-h-20`}
          maxLength={1000}
          onChange={(event) => setEnonce(event.target.value)}
          required
          value={enonce}
        />
      </label>

      {type === "qcm" ? (
        <fieldset className="mt-3 grid gap-2">
          <legend className="text-xs font-semibold text-slate-700">Choix (cochez la bonne réponse)</legend>
          {choix.map((valeur, index) => (
            <div className="flex items-center gap-2" key={index}>
              <input
                aria-label={`Bonne réponse : choix ${index + 1}`}
                checked={bonChoix === index}
                name="bon-choix"
                onChange={() => setBonChoix(index)}
                type="radio"
              />
              <input
                aria-label={`Choix ${index + 1}`}
                className={champ}
                maxLength={300}
                onChange={(event) =>
                  setChoix((actuels) => actuels.map((c, i) => (i === index ? event.target.value : c)))
                }
                value={valeur}
              />
            </div>
          ))}
        </fieldset>
      ) : type === "vrai_faux" ? (
        <fieldset className="mt-3 flex gap-4 text-sm text-slate-700">
          <legend className="mb-1 text-xs font-semibold text-slate-700">Bonne réponse</legend>
          {(["vrai", "faux"] as const).map((valeur) => (
            <label className="flex items-center gap-1.5" key={valeur}>
              <input
                checked={vraiFaux === valeur}
                name="vrai-faux"
                onChange={() => setVraiFaux(valeur)}
                type="radio"
              />
              {valeur === "vrai" ? "Vrai" : "Faux"}
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="mt-3 grid gap-1.5 text-xs font-semibold text-slate-700">
          <span>Réponses acceptées (une par ligne)</span>
          <textarea
            className={`${champ} min-h-16`}
            onChange={(event) => setReponses(event.target.value)}
            value={reponses}
          />
          <span className="font-normal text-slate-500">Les majuscules et les accents ne comptent pas.</span>
        </label>
      )}

      <label className="mt-3 grid gap-1.5 text-xs font-semibold text-slate-700">
        <span>Explication (facultative, montrée après la réponse)</span>
        <textarea
          className={`${champ} min-h-16`}
          maxLength={2000}
          onChange={(event) => setExplication(event.target.value)}
          value={explication}
        />
      </label>
      {erreur ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {erreur}
        </p>
      ) : null}
      <button
        className="mt-3 min-h-10 rounded-xl bg-slate-950 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
        disabled={envoi || !enonce.trim()}
        type="submit"
      >
        Ajouter la question
      </button>
    </form>
  );
}

function SessionQuiz({ carnetId, onFin }: { carnetId: string; onFin: () => void }) {
  const [questions, setQuestions] = useState<QuestionQuiz[] | null>(null);
  const [reponses, setReponses] = useState<Record<string, string>>({});
  const [resultat, setResultat] = useState<ResultatQuiz | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  useEffect(() => {
    fetchQuiz(carnetId)
      .then(setQuestions)
      .catch((cause) => setErreur(messageErreur(cause)));
  }, [carnetId]);

  async function valider(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!questions) return;
    setEnvoi(true);
    setErreur(null);
    try {
      setResultat(
        await corrigerQuiz(
          carnetId,
          questions.map((q) => ({ question_id: q.id, reponse: reponses[q.id] ?? "" })),
        ),
      );
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (erreur && !questions) {
    return (
      <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
        {erreur}
      </p>
    );
  }
  if (!questions) {
    return <p className="text-sm text-slate-500" role="status">Préparation du quiz…</p>;
  }

  const corrections = new Map(resultat?.corrections.map((c) => [c.question_id, c]) ?? []);

  return (
    <form
      aria-label="Quiz"
      className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
      onSubmit={(event) => void valider(event)}
    >
      {resultat ? (
        <p className="rounded-xl bg-indigo-50 p-4 text-sm font-semibold text-indigo-900" role="status">
          Score : {resultat.nb_correctes}/{resultat.nb_questions}
          {resultat.fiches_creees ? (
            <span className="mt-1 block font-normal">
              {resultat.fiches_creees === 1
                ? "1 question ratée a été ajoutée à vos fiches à réviser."
                : `${resultat.fiches_creees} questions ratées ont été ajoutées à vos fiches à réviser.`}
            </span>
          ) : null}
        </p>
      ) : null}
      <ol className="space-y-4">
        {questions.map((question, index) => {
          const correction = corrections.get(question.id);
          const nom = `reponse-${question.id}`;
          const options =
            question.type === "qcm"
              ? question.choix.map((c) => ({ valeur: c, libelle: c }))
              : question.type === "vrai_faux"
                ? [
                    { valeur: "vrai", libelle: "Vrai" },
                    { valeur: "faux", libelle: "Faux" },
                  ]
                : null;
          return (
            <li className="rounded-xl border border-slate-100 p-4" key={question.id}>
              <fieldset disabled={resultat !== null}>
                <legend className="text-sm font-semibold text-slate-900">
                  {index + 1}. {question.enonce}
                </legend>
                {options ? (
                  <div className="mt-2 grid gap-1.5">
                    {options.map((option) => (
                      <label className="flex items-center gap-2 text-sm text-slate-700" key={option.valeur}>
                        <input
                          checked={reponses[question.id] === option.valeur}
                          name={nom}
                          onChange={() => setReponses((r) => ({ ...r, [question.id]: option.valeur }))}
                          type="radio"
                          value={option.valeur}
                        />
                        {option.libelle}
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    aria-label={`Votre réponse à la question ${index + 1}`}
                    className={`${champ} mt-2`}
                    maxLength={300}
                    onChange={(event) => setReponses((r) => ({ ...r, [question.id]: event.target.value }))}
                    value={reponses[question.id] ?? ""}
                  />
                )}
              </fieldset>
              {correction ? (
                <div
                  className={`mt-3 rounded-lg p-3 text-sm ${
                    correction.correcte ? "bg-emerald-50 text-emerald-900" : "bg-red-50 text-red-900"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-semibold">
                    {correction.correcte ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {correction.correcte ? "Bonne réponse" : `Réponse attendue : ${correction.reponse_attendue}`}
                  </p>
                  {correction.explication ? <p className="mt-1">{correction.explication}</p> : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {erreur ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {erreur}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {resultat ? null : (
          <button
            className="min-h-10 rounded-xl bg-indigo-600 px-5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={envoi}
            type="submit"
          >
            Valider mes réponses
          </button>
        )}
        <button
          className="min-h-10 rounded-xl border border-slate-200 px-5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          onClick={onFin}
          type="button"
        >
          {resultat ? "Terminer" : "Abandonner"}
        </button>
      </div>
    </form>
  );
}

export function QuizPanel({ carnetId }: { carnetId: string }) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tentatives, setTentatives] = useState<Tentative[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      const [liste, essais] = await Promise.all([fetchQuestions(carnetId), fetchTentatives(carnetId)]);
      setQuestions(liste);
      setTentatives(essais);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId]);

  useEffect(() => {
    void charger();
  }, [charger]);

  async function retirer(questionId: string) {
    setErreur(null);
    try {
      await supprimerQuestion(carnetId, questionId);
      setQuestions((actuelles) => actuelles.filter((q) => q.id !== questionId));
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setASupprimer(null);
    }
  }

  if (enCours) {
    return (
      <SessionQuiz
        carnetId={carnetId}
        onFin={() => {
          setEnCours(false);
          void charger();
        }}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="titre-questions" className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900" id="titre-questions">
            Questions ({questions.length})
          </h2>
          <button
            className="min-h-9 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={questions.length === 0}
            onClick={() => setEnCours(true)}
            type="button"
          >
            Lancer le quiz
          </button>
        </div>
        {tentatives.length > 0 ? (
          <p className="mt-1 text-xs text-slate-500">
            Derniers scores :{" "}
            {tentatives
              .slice(0, 5)
              .map((t) => `${t.nb_correctes}/${t.nb_questions}`)
              .join(" · ")}
          </p>
        ) : null}
        {erreur ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {erreur}
          </p>
        ) : null}
        {chargement ? (
          <p className="mt-2 text-sm text-slate-500" role="status">Chargement des questions…</p>
        ) : questions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">Pas encore de question. Écrivez-en une ci-dessous.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {questions.map((question) => (
              <li className="flex items-start justify-between gap-3 py-3" key={question.id}>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-500">
                    {LIBELLES_TYPE[question.type]}
                    {question.origine === "ia" ? <BadgeIa /> : null}
                  </p>
                  <p className="text-sm text-slate-900">{question.enonce}</p>
                </div>
                {aSupprimer === question.id ? (
                  <span className="flex shrink-0 items-center gap-2 text-xs">
                    <button className="font-semibold text-red-700 underline" onClick={() => void retirer(question.id)} type="button">
                      Confirmer
                    </button>
                    <button className="text-slate-500 underline" onClick={() => setASupprimer(null)} type="button">
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button
                    aria-label={`Supprimer la question ${question.enonce}`}
                    className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"
                    onClick={() => setASupprimer(question.id)}
                    type="button"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <NouvelleQuestion carnetId={carnetId} onAjout={(q) => setQuestions((actuelles) => [...actuelles, q])} />
    </div>
  );
}
