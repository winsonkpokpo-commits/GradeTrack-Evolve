"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Search, Sparkles, Target, Trash2, XCircle } from "lucide-react";

import { boutonNeutre, petitDanger, petitNeutre } from "@/components/ui/boutons";
import { ReponseCitee } from "@/components/carnet/reponse-citee";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import {
  corrigerQuiz,
  creerQuestion,
  expliquerErreur,
  fetchQuestions,
  fetchQuiz,
  fetchTentatives,
  lancerEntrainement,
  supprimerQuestion,
  type Citation,
  type CorrectionQuestion,
  type Question,
  type QuestionQuiz,
  type ReponseCarnet,
  type ResultatQuiz,
  type Tentative,
  type TypeQuestion,
} from "@/lib/api/etude";
import { sansMarques } from "@/lib/texte/riche";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const champ =
  "w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const LIBELLES_TYPE: Record<TypeQuestion, string> = {
  qcm: "QCM",
  vrai_faux: "Vrai ou faux",
  reponse_courte: "Réponse courte",
};

function BadgeIa() {
  const t = useT();
  return (
    <span className="ml-2 rounded-full bg-indigo-50 px-1.5 py-0.5 align-middle text-xs font-semibold text-indigo-700" title={t("Créée par Eureka à partir de vos sources")}>
      {t("Eureka")}
    </span>
  );
}

const TITRE_ENTRAINEMENT = "Entraînement ciblé";

function texteFichesCreees(t: Traducteur, nombre: number | undefined): string {
  if (!nombre) return "";
  return nombre === 1
    ? t("1 question ratée a été ajoutée à vos fiches à réviser.")
    : t("{0} questions ratées ont été ajoutées à vos fiches à réviser.", nombre);
}

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

function NouvelleQuestion({ carnetId, onAjout }: { carnetId: string; onAjout: (question: Question) => void }) {
  const t = useT();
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
        setErreur(t("Écrivez au moins deux choix et cochez la bonne réponse."));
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
        setErreur(t("Indiquez au moins une réponse acceptée."));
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
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <form
      aria-labelledby="titre-nouvelle-question"
      className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
      onSubmit={(event) => void envoyer(event)}
    >
      <h2 className="text-2xl font-bold" id="titre-nouvelle-question">
        {t("Nouvelle question")}
      </h2>
      <fieldset className="mt-3 flex flex-wrap gap-2">
        <legend className="sr-only">{t("Type de question")}</legend>
        {(Object.keys(LIBELLES_TYPE) as TypeQuestion[]).map((valeur) => (
          <label
            className={`cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              type === valeur ? "border-indigo-600 bg-indigo-50 text-indigo-800" : "border-slate-200 text-slate-700"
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
            {t(LIBELLES_TYPE[valeur])}</label>
        ))}
      </fieldset>
      <label className="mt-3 grid gap-1.5 text-sm font-semibold text-slate-700">
        <span>{t("Énoncé")}</span>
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
          <legend className="text-sm font-semibold text-slate-700">{t("Choix (cochez la bonne réponse)")}</legend>
          {choix.map((valeur, index) => (
            <div className="flex items-center gap-2" key={index}>
              <input
                aria-label={t("Bonne réponse : choix {0}", index + 1)}
                checked={bonChoix === index}
                name="bon-choix"
                onChange={() => setBonChoix(index)}
                type="radio"
              />
              <input
                aria-label={t("Choix {0}", index + 1)}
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
          <legend className="mb-1 text-sm font-semibold text-slate-700">{t("Bonne réponse")}</legend>
          {(["vrai", "faux"] as const).map((valeur) => (
            <label className="flex items-center gap-1.5" key={valeur}>
              <input
                checked={vraiFaux === valeur}
                name="vrai-faux"
                onChange={() => setVraiFaux(valeur)}
                type="radio"
              />
              {valeur === "vrai" ? t("Vrai") : t("Faux")}
            </label>
          ))}
        </fieldset>
      ) : (
        <label className="mt-3 grid gap-1.5 text-sm font-semibold text-slate-700">
          <span>{t("Réponses acceptées (une par ligne)")}</span>
          <textarea
            className={`${champ} min-h-16`}
            onChange={(event) => setReponses(event.target.value)}
            value={reponses}
          />
          <span className="font-normal text-slate-700">{t("Les majuscules et les accents ne comptent pas.")}</span>
        </label>
      )}

      <label className="mt-3 grid gap-1.5 text-sm font-semibold text-slate-700">
        <span>{t("Explication (facultative, montrée après la réponse)")}</span>
        <textarea
          className={`${champ} min-h-16`}
          maxLength={2000}
          onChange={(event) => setExplication(event.target.value)}
          value={explication}
        />
      </label>
      {erreur ? (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}
      <button
        className="mt-3 min-h-11 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        disabled={envoi || !enonce.trim()}
        type="submit"
      >
        {t("Ajouter la question")}
      </button>
    </form>
  );
}

type Explication =
  | { etat: "en_cours" }
  | { etat: "ok"; reponse: ReponseCarnet }
  | { etat: "erreur"; message: string };

function SessionQuiz({
  carnetId,
  questionsImposees,
  titre,
  onFin,
  onCitation,
  onEntrainement,
  onFichesCreees,
  sujet,
}: {
  carnetId: string;
  sujet?: string;
  /** Questions d'un entraînement ciblé ; sinon tout le quiz du carnet. */
  questionsImposees?: QuestionQuiz[];
  titre?: string;
  onFin: () => void;
  onCitation?: (citation: Citation) => void;
  onEntrainement?: (questions: QuestionQuiz[]) => void;
  onFichesCreees?: () => void;
}) {
  const t = useT();
  const [questions, setQuestions] = useState<QuestionQuiz[] | null>(questionsImposees ?? null);
  const [reponses, setReponses] = useState<Record<string, string>>({});
  const [resultat, setResultat] = useState<ResultatQuiz | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [explications, setExplications] = useState<Record<string, Explication>>({});
  const [entrainement, setEntrainement] = useState<{ enCours: boolean; erreur: string | null }>({
    enCours: false,
    erreur: null,
  });
  // Une seule zone d'annonce pour les lecteurs d'écran.
  const [annonce, setAnnonce] = useState("");

  useEffect(() => {
    if (questionsImposees) return;
    fetchQuiz(carnetId)
      .then(setQuestions)
      .catch((cause) => setErreur(messageErreur(t, cause)));
  }, [carnetId, questionsImposees, t]);

  async function valider(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!questions) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const corrige = await corrigerQuiz(
        carnetId,
        questions.map((q) => ({ question_id: q.id, reponse: reponses[q.id] ?? "" })),
      );
      setResultat(corrige);
      setAnnonce(t("Score : {0}/{1}. {2}", corrige.nb_correctes, corrige.nb_questions, texteFichesCreees(t, corrige.fiches_creees)).trim());
      if (corrige.fiches_creees) onFichesCreees?.();
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function expliquer(correction: CorrectionQuestion) {
    const id = correction.question_id;
    setExplications((actuelles) => ({ ...actuelles, [id]: { etat: "en_cours" } }));
    setAnnonce(t("Eureka relit votre cours…"));
    try {
      const reponse = await expliquerErreur(carnetId, id, correction.reponse_donnee);
      setExplications((actuelles) => ({ ...actuelles, [id]: { etat: "ok", reponse } }));
      setAnnonce(t("Explication prête."));
    } catch (cause) {
      const message = messageErreur(t, cause);
      setExplications((actuelles) => ({ ...actuelles, [id]: { etat: "erreur", message } }));
      setAnnonce(message);
    }
  }

  async function sEntrainer(questionIds: string[]) {
    if (!onEntrainement) return;
    setEntrainement({ enCours: true, erreur: null });
    setAnnonce(t("Eureka prépare des questions sur vos erreurs…"));
    try {
      const { questions: nouvelles } = await lancerEntrainement(carnetId, questionIds);
      onEntrainement(nouvelles);
    } catch (cause) {
      const message = messageErreur(t, cause);
      setEntrainement({ enCours: false, erreur: message });
      setAnnonce(message);
    }
  }

  if (erreur && !questions) {
    return (
      <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
        {t(erreur)}</p>
    );
  }
  if (!questions) {
    return <p className="text-sm text-slate-700" role="status">{t("Préparation du quiz…")}</p>;
  }

  const corrections = new Map(resultat?.corrections.map((c) => [c.question_id, c]) ?? []);
  const ratees = resultat?.corrections.filter((c) => !c.correcte).map((c) => c.question_id) ?? [];

  return (
    <form
      aria-label={titre ?? t("Quiz")}
      className="space-y-4 rounded-3xl bg-indigo-50 p-5 sm:p-7"
      onSubmit={(event) => void valider(event)}
    >
      {titre ? (
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold">
            <Target className="h-5 w-5 text-indigo-600" aria-hidden="true" />
            {titre}
          </h2>
          <p className="mt-0.5 text-sm text-slate-700">
            {t("De nouvelles questions d’Eureka sur les notions que vous ratez, tirées de vos sources.")}
          </p>
        </div>
      ) : null}
      {resultat ? (
        <div className="rounded-2xl bg-sauge p-4 text-indigo-900">
          <p className="font-semibold">
            {t("Score : {0}/{1}", resultat.nb_correctes, resultat.nb_questions)}
            {resultat.fiches_creees ? (
              <span className="mt-1 block font-normal">{texteFichesCreees(t, resultat.fiches_creees)}</span>
            ) : null}
          </p>
          {sujet && ratees.length * 2 >= resultat.nb_questions ? (
            <Link className={`mt-3 ${boutonNeutre}`} href={`/dashboard/ressources?${new URLSearchParams({ q: sujet.slice(0, 100) })}`}>
              <Search aria-hidden="true" className="h-4 w-4" />
              {t("Trouver une autre explication")}
            </Link>
          ) : null}
          {ratees.length > 0 && onEntrainement ? (
            <div className="mt-3">
              <button
                className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                disabled={entrainement.enCours}
                onClick={() => void sEntrainer(ratees)}
                type="button"
              >
                <Target className="h-4 w-4" aria-hidden="true" />
                {entrainement.enCours ? t("Eureka prépare vos questions…") : t("M’entraîner sur mes erreurs avec Eureka")}
              </button>
              {entrainement.erreur ? (
                <p className="mt-2 text-xs text-red-800">{t(entrainement.erreur)}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <ol className="space-y-4">
        {questions.map((question, index) => {
          const correction = corrections.get(question.id);
          const explication = explications[question.id];
          const nom = `reponse-${question.id}`;
          const options =
            question.type === "qcm"
              ? question.choix.map((c) => ({ valeur: c, libelle: c }))
              : question.type === "vrai_faux"
                ? [
                    { valeur: "vrai", libelle: t("Vrai") },
                    { valeur: "faux", libelle: t("Faux") },
                  ]
                : null;
          return (
            <li className="rounded-2xl bg-white p-4" key={question.id}>
              <fieldset disabled={resultat !== null}>
                <legend className="text-sm font-semibold text-slate-900">
                  {index + 1}. <TexteEnLigne texte={question.enonce} />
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
                        <span className="min-w-0"><TexteEnLigne texte={option.libelle} /></span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <input
                    aria-label={t("Votre réponse à la question {0}", index + 1)}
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
                    correction.correcte ? "bg-sauge text-indigo-900" : "bg-terre text-indigo-900"
                  }`}
                >
                  <p className="flex items-center gap-1.5 font-semibold">
                    {correction.correcte ? (
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <XCircle className="h-4 w-4" aria-hidden="true" />
                    )}
                    {correction.correcte ? t("Bonne réponse") : <span>{t("Réponse attendue :")}{" "}<TexteEnLigne texte={correction.reponse_attendue} /></span>}
                  </p>
                  {correction.explication ? <p className="mt-1"><TexteEnLigne texte={correction.explication} /></p> : null}
                  {!correction.correcte ? (
                    explication?.etat === "ok" ? (
                      <div className="mt-3">
                        <ReponseCitee onCitation={onCitation} reponse={explication.reponse} />
                      </div>
                    ) : explication?.etat === "en_cours" ? (
                      <p className="mt-2 text-xs text-red-800">{t("Eureka relit votre cours…")}</p>
                    ) : (
                      <div className="mt-2">
                        <button
                          aria-label={t("Comprendre mon erreur à la question {0}", index + 1)}
                          className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-50"
                          onClick={() => void expliquer(correction)}
                          type="button"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          {explication?.etat === "erreur" ? t("Réessayer l’explication") : t("Comprendre mon erreur")}
                        </button>
                        {explication?.etat === "erreur" ? (
                          <p className="mt-1 text-sm">{t(explication.message)}</p>
                        ) : null}
                      </div>
                    )
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {erreur ? (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {resultat ? null : (
          <button
            className="min-h-11 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            disabled={envoi}
            type="submit"
          >
            {t("Valider mes réponses")}
          </button>
        )}
        <button
          className="min-h-10 rounded-xl border border-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          onClick={onFin}
          type="button"
        >
          {resultat ? t("Terminer") : t("Abandonner")}
        </button>
      </div>
      <p aria-live="polite" className="sr-only" role="status">
        {t(annonce)}</p>
    </form>
  );
}

type Session = { cle: number; questions?: QuestionQuiz[]; titre?: string };

export function QuizPanel({
  actualisation = 0,
  carnetId,
  entrainement = null,
  onCitation,
  onFichesCreees,
  sujet,
}: {
  /** Change quand des questions ont été créées ailleurs (IA) : recharge la liste. */
  actualisation?: number;
  carnetId: string;
  /** Entraînement préparé ailleurs (points faibles) : lancé dès qu'il change. */
  entrainement?: { cle: number; questions: QuestionQuiz[] } | null;
  onCitation?: (citation: Citation) => void;
  onFichesCreees?: () => void;
  /** Titre du carnet : ce qu'on cherche après un quiz difficile. */
  sujet?: string;
}) {
  const t = useT();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [tentatives, setTentatives] = useState<Tentative[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [aSupprimer, setASupprimer] = useState<string | null>(null);

  useEffect(() => {
    if (entrainement) {
      setSession({ cle: entrainement.cle, questions: entrainement.questions, titre: TITRE_ENTRAINEMENT });
    }
  }, [entrainement]);

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      const [liste, essais] = await Promise.all([fetchQuestions(carnetId), fetchTentatives(carnetId)]);
      setQuestions(liste);
      setTentatives(essais);
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [carnetId, t]);

  useEffect(() => {
    void charger();
  }, [charger, actualisation]);

  async function retirer(questionId: string) {
    setErreur(null);
    try {
      await supprimerQuestion(carnetId, questionId);
      setQuestions((actuelles) => actuelles.filter((q) => q.id !== questionId));
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setASupprimer(null);
    }
  }

  if (session) {
    return (
      <SessionQuiz
        carnetId={carnetId}
        key={session.cle}
        onCitation={onCitation}
        onEntrainement={(nouvelles) =>
          setSession({ cle: Date.now(), questions: nouvelles, titre: TITRE_ENTRAINEMENT })
        }
        onFichesCreees={onFichesCreees}
        sujet={sujet}
        onFin={() => {
          setSession(null);
          void charger();
        }}
        questionsImposees={session.questions}
        titre={session.titre}
      />
    );
  }

  return (
    <div className="space-y-6">
      <section aria-labelledby="titre-questions" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-2xl font-bold" id="titre-questions">
            {t("Questions ({0})", questions.length)}
          </h2>
          <button
            className="min-h-11 rounded-xl bg-indigo-900 px-4 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            disabled={questions.length === 0}
            onClick={() => setSession({ cle: Date.now() })}
            type="button"
          >
            {t("Lancer le quiz")}
          </button>
        </div>
        {tentatives.length > 0 ? (
          <p className="mt-1 text-sm text-slate-700">
            {t("Derniers scores : {0}", tentatives
              .slice(0, 5)
              .map((t) => `${t.nb_correctes}/${t.nb_questions}`)
              .join(", "))}
          </p>
        ) : null}
        {erreur ? (
          <p className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
            {t(erreur)}</p>
        ) : null}
        {chargement ? (
          <p className="mt-2 text-sm text-slate-700" role="status">{t("Chargement des questions…")}</p>
        ) : questions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-700">{t("Pas encore de question. Écrivez-en une ci-dessous.")}</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {questions.map((question) => (
              <li className="flex items-start justify-between gap-3 rounded-2xl bg-white p-4" key={question.id}>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700">
                    {t(LIBELLES_TYPE[question.type])}{question.origine === "ia" ? <BadgeIa /> : null}
                  </p>
                  <p className="text-sm text-slate-900"><TexteEnLigne texte={question.enonce} /></p>
                </div>
                {aSupprimer === question.id ? (
                  <span className="flex shrink-0 items-center gap-2 text-sm">
                    <button className={petitDanger} onClick={() => void retirer(question.id)} type="button">
                      {t("Confirmer")}
                    </button>
                    <button className={petitNeutre} onClick={() => setASupprimer(null)} type="button">
                      {t("Annuler")}
                    </button>
                  </span>
                ) : (
                  <button
                    aria-label={t("Supprimer la question {0}", sansMarques(question.enonce))}
                    className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-indigo-50 hover:text-red-800"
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
