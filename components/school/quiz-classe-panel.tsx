"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, PenLine, Plus, Send, Sparkles, Trash2 } from "lucide-react";

import { Destinataires, type ClasseCible } from "@/components/school/destinataires";
import { PastilleMatiere, styleMatiere } from "@/components/school/pastille-matiere";
import { RattrapagePanel } from "@/components/school/rattrapage-panel";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { fetchCahier, type Cahier } from "@/lib/api/cahier";
import {
  enregistrerQuiz,
  envoyerQuiz,
  fetchQuiz,
  fetchQuizClasse,
  proposerQuestions,
  supprimerQuiz,
  type QuestionResultat,
  type QuestionSaisie,
  type QuizDetail,
  type QuizResume,
} from "@/lib/api/quiz-classe";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const principal =
  "inline-flex min-h-11 items-center gap-2 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60";
const secondaire =
  "inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";
// Mêmes bornes que l'API.
const COURS_MIN = 80;
const COURS_MAX = 12_000;

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");
const vide = (): QuestionSaisie => ({ enonce: "", choix: ["", "", ""], bonne: 1, explication: null });

type Brouillon = { id: string | null; matiere: string; titre: string; questions: QuestionSaisie[] };

/** Quiz d'une classe : le professeur prépare et envoie, puis voit ce qu'il faut réexpliquer. */
export function QuizClassePanel({ classe, classeId }: { classe: ClasseCible; classeId: string }) {
  const t = useT();
  const [quiz, setQuiz] = useState<QuizResume[] | null>(null);
  const [cahier, setCahier] = useState<Cahier | null>(null);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [resultat, setResultat] = useState<QuizDetail | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const [liste, lu] = await Promise.all([fetchQuizClasse(classeId), fetchCahier(classeId)]);
    setQuiz(liste);
    setCahier(lu);
  }, [classeId]);

  const demarrer = useCallback(() => {
    setErreur(null);
    charger().catch((cause) => setErreur(message(t, cause)));
  }, [charger, t]);
  useEffect(demarrer, [demarrer]);

  async function agir(action: () => Promise<unknown>) {
    setEnvoi(true);
    setErreur(null);
    setStatut(null);
    try {
      await action();
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  const ouvrir = (q: QuizResume) =>
    agir(async () => {
      const detail = await fetchQuiz(q.id);
      if (detail.publie_le || !detail.modifiable) return setResultat(detail);
      setBrouillon({
        id: detail.id,
        matiere: detail.matiere_id,
        titre: detail.titre,
        questions: detail.questions.map(({ enonce, choix, bonne, explication }) => ({ enonce, choix, bonne, explication })),
      });
    });

  const enregistrer = (b: Brouillon, envoyer: boolean) =>
    agir(async () => {
      const { id } = await enregistrerQuiz(classeId, b.id, {
        matiere_id: b.matiere,
        titre: b.titre.trim(),
        questions: b.questions,
      });
      // Si l'envoi échoue ensuite, un nouvel essai ne crée pas de doublon.
      setBrouillon({ ...b, id });
      if (envoyer) await envoyerQuiz(id);
      setBrouillon(null);
      setStatut(envoyer ? t("Quiz envoyé en {0} : il est en haut de l’accueil de chaque élève.", classe.nom) : t("Brouillon enregistré : les élèves ne le voient pas encore."));
      await charger();
    });

  const retirer = (q: { id: string; titre: string; publie_le: string | null }) => {
    if (!window.confirm(t("Supprimer « {0} »{1} ?", q.titre, q.publie_le ? t(" et les réponses des élèves") : ""))) return;
    void agir(async () => {
      await supprimerQuiz(q.id);
      setResultat(null);
      setStatut(t("Quiz supprimé."));
      await charger();
    });
  };

  const retour = (
    <>
      <p className="text-sm font-medium text-emerald-800 empty:hidden" role="status">
        {statut}
      </p>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : null}
    </>
  );

  if (!quiz || !cahier) {
    return (
      <section className={`${carte} space-y-3`}>
        {retour}
        {erreur ? (
          <button className={secondaire} onClick={demarrer} type="button">
            {t("Réessayer")}
          </button>
        ) : (
          <p className="text-sm text-slate-700" role="status">
            {t("Chargement des quiz…")}
          </p>
        )}
      </section>
    );
  }

  if (brouillon) {
    return (
      <section className={`${carte} flex flex-col gap-5`}>
        <Editeur
          brouillon={brouillon}
          cahier={cahier}
          classe={classe}
          classeId={classeId}
          envoi={envoi}
          onAnnuler={() => {
            if (window.confirm(t("Fermer sans enregistrer les changements ?"))) {
              setErreur(null);
              setBrouillon(null);
            }
          }}
          onChange={setBrouillon}
          onEnregistrer={enregistrer}
          retour={retour}
        />
      </section>
    );
  }

  if (resultat) {
    return (
      <section className={`${carte} flex flex-col gap-5`}>
        {retour}
        <Resultat quiz={resultat} />
        {resultat.publie_le ? <RattrapagePanel classeId={classeId} key={resultat.id} quiz={resultat} /> : null}
        <div className="flex flex-wrap gap-2">
          <button className={secondaire} onClick={() => setResultat(null)} type="button">
            {t("Retour aux quiz")}
          </button>
          {resultat.modifiable ? (
            <button className={`${secondaire} !text-rose-800`} disabled={envoi} onClick={() => retirer(resultat)} type="button">
              {t("Supprimer le quiz")}
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  return (
    <section className={`${carte} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold">{t("Quiz de la classe")}</h2>
          <p className="text-sm text-slate-700">{t("Pour savoir ce qui est compris. Jamais compté dans la moyenne.")}</p>
        </div>
        {cahier.matieres.length ? (
          <button
            className={principal}
            onClick={() => {
              setStatut(null);
              setBrouillon({ id: null, matiere: cahier.matieres[0].matiere_id, titre: "", questions: [] });
            }}
            type="button"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t("Nouveau quiz")}
          </button>
        ) : null}
      </div>
      {retour}
      {quiz.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-700">
          {t("Aucun quiz pour l’instant.{0}", cahier.matieres.length ? t(" Collez un cours, et les questions sont proposées pour vous.") : "")}
        </p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {quiz.map((q) => (
            <li className={`flex flex-col gap-3 rounded-2xl p-4 ${styleMatiere(q.matiere).doux}`} key={q.id}>
              <div className="flex items-start gap-3">
                <PastilleMatiere nom={q.matiere} />
                <p className="min-w-0 break-words text-sm">
                  <span className="block font-semibold text-slate-900">{q.titre}</span>
                  <span className="text-slate-700">
                    {t("{0}, {1} question{2}", t(q.matiere), q.nb_questions, q.nb_questions > 1 ? "s" : "")}
                  </span>
                </p>
              </div>
              {q.publie_le ? (
                <label className="text-sm text-slate-900">
                  <strong>
                    {t("{0} sur {1}", q.nb_copies, q.nb_eleves)}
                  </strong>{" "}{t("ont répondu{0}", q.reussite === null ? "" : t(", {0} % de réussite", q.reussite))}
                  <progress className="mt-1 block w-full" max={Math.max(q.nb_eleves, 1)} value={q.nb_copies} />
                </label>
              ) : (
                <p className="flex items-center gap-1.5 self-start rounded-lg bg-sable px-2.5 py-1.5 text-sm font-bold text-indigo-900">
                  <PenLine aria-hidden="true" className="h-4 w-4" />
                  {t("Brouillon, les élèves ne le voient pas")}
                </p>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                <button
                  aria-label={t("{0} : {1}", q.publie_le || !q.modifiable ? t("Voir les résultats") : t("Relire et envoyer"), q.titre)}
                  className={secondaire}
                  disabled={envoi}
                  onClick={() => void ouvrir(q)}
                  type="button"
                >
                  {q.publie_le || !q.modifiable ? t("Voir les résultats") : t("Relire et envoyer")}
                </button>
                {q.modifiable && !q.publie_le ? (
                  <button
                    aria-label={t("Supprimer {0}", q.titre)}
                    className={`${secondaire} !text-rose-800`}
                    disabled={envoi}
                    onClick={() => retirer(q)}
                    type="button"
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Etape({ n, children }: { n: number; children: string }) {
  return (
    <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
      <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-indigo-700 text-sm text-white">
        {n}
      </span>
      {children}
    </h3>
  );
}

function Editeur({
  brouillon: b,
  cahier,
  classe,
  classeId,
  envoi,
  retour,
  onChange,
  onEnregistrer,
  onAnnuler,
}: {
  brouillon: Brouillon;
  cahier: Cahier;
  classe: ClasseCible;
  classeId: string;
  envoi: boolean;
  retour: React.ReactNode;
  onChange: React.Dispatch<React.SetStateAction<Brouillon | null>>;
  onEnregistrer: (brouillon: Brouillon, envoyer: boolean) => Promise<void>;
  onAnnuler: () => void;
}) {
  const t = useT();
  const id = useId();
  const [cours, setCours] = useState("");
  const [ia, setIa] = useState<{ etat: "attente" } | { etat: "fait"; texte: string } | { etat: "erreur"; texte: string } | null>(null);
  const textes = cahier.documents.filter((d) => d.contenu && d.contenu.length >= COURS_MIN);
  const complet =
    b.titre.trim() !== "" &&
    b.questions.length > 0 &&
    b.questions.every((q) => {
      const choix = q.choix.map((c) => c.trim().toLowerCase());
      return q.enonce.trim() && choix.every(Boolean) && new Set(choix).size === choix.length;
    });

  const modifier = (i: number, plus: Partial<QuestionSaisie>) =>
    onChange({ ...b, questions: b.questions.map((q, n) => (n === i ? { ...q, ...plus } : q)) });

  async function proposer() {
    setIa({ etat: "attente" });
    try {
      const { questions, restantes } = await proposerQuestions(classeId, b.matiere, cours.trim());
      // Ce qui a été écrit pendant l'attente est gardé.
      onChange((actuel) => actuel && { ...actuel, questions: [...actuel.questions, ...questions].slice(0, 20) });
      setIa({
        etat: "fait",
        texte: t("{0} question{1}. Relisez-les : Eureka est une IA et peut se tromper. Il vous reste {2} proposition{3} aujourd’hui.", questions.length, questions.length > 1 ? t("s proposées") : t(" proposée"), restantes, restantes > 1 ? "s" : ""),
      });
    } catch (cause) {
      setIa({ etat: "erreur", texte: message(t, cause) });
    }
  }

  return (
    <>
      <h2 className="text-2xl font-bold">{b.id ? t("Modifier le quiz") : t("Nouveau quiz")}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={etiquette} htmlFor={`${id}-titre`}>
            {t("Titre")}
          </label>
          <input
            className={champ}
            id={`${id}-titre`}
            maxLength={120}
            onChange={(e) => onChange({ ...b, titre: e.target.value })}
            value={b.titre}
          />
        </div>
        {cahier.matieres.length > 1 ? (
          <div>
            <label className={etiquette} htmlFor={`${id}-matiere`}>
              {t("Matière")}
            </label>
            <select
              className={champ}
              id={`${id}-matiere`}
              onChange={(e) => onChange({ ...b, matiere: e.target.value })}
              value={b.matiere}
            >
              {cahier.matieres.map((m) => (
                <option key={m.matiere_id} value={m.matiere_id}>
                  {t(m.nom)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      <div className="space-y-3 rounded-2xl bg-indigo-50 p-4">
        <Etape n={1}>{t("Donnez le cours, les questions arrivent")}</Etape>
        {textes.length ? (
          <div className="flex flex-wrap gap-2">
            {textes.slice(0, 6).map((d) => (
              <button className={secondaire} key={d.id} onClick={() => setCours((d.contenu ?? "").slice(0, COURS_MAX))} type="button">
                <PastilleMatiere nom={d.matiere} petite />
                {d.titre}
              </button>
            ))}
          </div>
        ) : null}
        <label className={etiquette} htmlFor={`${id}-cours`}>
          {t("Texte du cours. N’écrivez aucun nom d’élève : ce texte est envoyé à Eureka.")}
        </label>
        <textarea
          className={`${champ} max-h-72 min-h-28 [field-sizing:content]`}
          id={`${id}-cours`}
          maxLength={COURS_MAX}
          onChange={(e) => setCours(e.target.value)}
          value={cours}
        />
        <button
          className={principal}
          disabled={cours.trim().length < COURS_MIN || ia?.etat === "attente" || b.questions.length >= 20}
          onClick={() => void proposer()}
          type="button"
        >
          <Sparkles aria-hidden="true" className="h-4 w-4" />
          {ia?.etat === "attente" ? t("Eureka prépare les questions…") : t("Proposer des questions")}
        </button>
        <p className="text-sm font-medium text-slate-900 empty:hidden" role="status">
          {ia?.etat === "fait" ? ia.texte : null}
        </p>
        {ia?.etat === "erreur" ? (
          <p className="text-sm font-medium text-rose-800" role="alert">
            {ia.texte}
          </p>
        ) : null}
      </div>

      <div className="space-y-3">
        <Etape n={2}>{t("Relisez : touchez le cercle de la bonne réponse")}</Etape>
        <ol className="space-y-3">
          {b.questions.map((q, i) => (
            <li key={i}>
              <fieldset className="space-y-2 rounded-2xl border border-slate-200 p-4">
                <legend className="px-1 text-sm font-semibold text-slate-900">{t("Question {0}", i + 1)}</legend>
                <textarea
                  aria-label={t("Énoncé de la question {0}", i + 1)}
                  className={`${champ} [field-sizing:content]`}
                  maxLength={500}
                  onChange={(e) => modifier(i, { enonce: e.target.value })}
                  value={q.enonce}
                />
                {q.choix.map((c, n) => (
                  <div className="flex items-center gap-2" key={n}>
                    <input
                      aria-label={t("Question {0} : la bonne réponse est le choix {1}", i + 1, n + 1)}
                      checked={q.bonne === n + 1}
                      className="h-7 w-7 shrink-0 accent-emerald-700"
                      name={`${id}-bonne-${i}`}
                      onChange={() => modifier(i, { bonne: n + 1 })}
                      type="radio"
                    />
                    <input
                      aria-label={t("Question {0}, choix {1}", i + 1, n + 1)}
                      className={`${champ} ${q.bonne === n + 1 ? "!border-2 !border-emerald-700 !bg-emerald-50" : ""}`}
                      maxLength={200}
                      onChange={(e) => modifier(i, { choix: q.choix.map((x, k) => (k === n ? e.target.value : x)) })}
                      value={c}
                    />
                    {q.choix.length > 2 ? (
                      <button
                        aria-label={t("Question {0} : retirer le choix {1}", i + 1, n + 1)}
                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-700 hover:bg-slate-100"
                        onClick={() =>
                          modifier(i, {
                            choix: q.choix.filter((_, k) => k !== n),
                            // La bonne réponse garde sa place ; retirée, c'est la première.
                            bonne: q.bonne === n + 1 ? 1 : q.bonne > n + 1 ? q.bonne - 1 : q.bonne,
                          })
                        }
                        type="button"
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
                <input
                  aria-label={t("Explication de la question {0}", i + 1)}
                  className={champ}
                  maxLength={1000}
                  onChange={(e) => modifier(i, { explication: e.target.value || null })}
                  placeholder={t("Explication montrée après la réponse (facultatif)")}
                  value={q.explication ?? ""}
                />
                <div className="flex flex-wrap gap-2">
                  {q.choix.length < 5 ? (
                    <button className={secondaire} onClick={() => modifier(i, { choix: [...q.choix, ""] })} type="button">
                      <Plus aria-hidden="true" className="h-4 w-4" />
                      {t("Choix")}
                    </button>
                  ) : null}
                  <button
                    aria-label={t("Retirer la question {0}", i + 1)}
                    className={`${secondaire} !text-rose-800`}
                    onClick={() => onChange({ ...b, questions: b.questions.filter((_, k) => k !== i) })}
                    type="button"
                  >
                    {t("Retirer")}
                  </button>
                </div>
              </fieldset>
            </li>
          ))}
        </ol>
        {b.questions.length < 20 ? (
          <button className={secondaire} onClick={() => onChange({ ...b, questions: [...b.questions, vide()] })} type="button">
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t("Écrire une question")}
          </button>
        ) : null}
      </div>

      <div className="space-y-3">
        <Etape n={3}>{t("Envoyez à la classe")}</Etape>
        {complet ? null : (
          <p className="text-sm text-slate-700">
            {t("Il faut un titre, au moins une question, et des choix tous remplis et différents.")}
          </p>
        )}
        {retour}
        <Destinataires classe={classe} />
        <div className="flex flex-wrap gap-2">
          <button
            className={principal}
            disabled={!complet || envoi}
            onClick={() => {
              if (window.confirm(t("Envoyer ce quiz en {0} ? Les questions ne changeront plus.", classe.nom))) void onEnregistrer(b, true);
            }}
            type="button"
          >
            <Send aria-hidden="true" className="h-4 w-4" />
            {t("Envoyer en {0}", classe.nom)}
          </button>
          <button className={secondaire} disabled={!complet || envoi} onClick={() => void onEnregistrer(b, false)} type="button">
            {t("Garder en brouillon")}
          </button>
          <button className={secondaire} disabled={envoi} onClick={onAnnuler} type="button">
            {t("Fermer")}
          </button>
        </div>
      </div>
    </>
  );
}

const reussite = (q: QuestionResultat) => (q.nb_reponses ? Math.round((q.repartition[q.bonne - 1] / q.nb_reponses) * 100) : null);

/** Les questions les plus ratées d'abord : c'est ce qu'il faut réexpliquer. */
function Resultat({ quiz }: { quiz: QuizDetail }) {
  const t = useT();
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), []);
  const rendues = quiz.eleves.filter((e) => e.bonnes !== null);
  const absents = quiz.eleves.filter((e) => e.bonnes === null);
  const total = quiz.questions.length;
  const nom = (e: QuizDetail["eleves"][number]) => [e.prenom, e.nom].filter(Boolean).join(" ") || t("Élève");
  const questions = [...quiz.questions].sort((a, b) => (reussite(a) ?? 101) - (reussite(b) ?? 101));
  return (
    <>
      <div className="flex items-center gap-3">
        <PastilleMatiere nom={quiz.matiere} />
        <div>
          <h2 className="text-2xl font-bold focus:outline-none" ref={titre} tabIndex={-1}>
            {quiz.titre}
          </h2>
          <p className="text-sm text-slate-700">
            {t("{0} élève{1} sur {2} {3} répondu", rendues.length, rendues.length > 1 ? "s" : "", quiz.eleves.length, rendues.length > 1 ? t("ont") : t("a"))}
          </p>
        </div>
      </div>
      {rendues.length === 0 ? (
        <p className="text-sm text-slate-700">
          {quiz.publie_le ? t("Les résultats apparaîtront dès la première réponse.") : t("Ce quiz n’est pas encore envoyé.")}
        </p>
      ) : null}
      <ol className="space-y-3">
        {questions.map((q) => {
          const taux = reussite(q);
          const faible = taux !== null && taux < 50;
          const erreurs = q.repartition.map((n, i) => ({ n, i })).filter((x) => x.i !== q.bonne - 1 && x.n > 0);
          const pire = erreurs.sort((a, b) => b.n - a.n)[0];
          return (
            <li className="rounded-2xl border border-slate-200 p-4 text-sm" key={q.id}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 flex-1 basis-60 break-words font-semibold text-slate-900"><TexteEnLigne texte={q.enonce} /></p>
                {taux === null ? null : (
                  <p className={`flex items-center gap-1 font-semibold ${faible ? "text-red-800" : taux < 75 ? "text-amber-900" : "text-emerald-800"}`}>
                    {taux < 75 ? <AlertTriangle aria-hidden="true" className="h-4 w-4" /> : <CheckCircle2 aria-hidden="true" className="h-4 w-4" />}
                    {faible ? t("À réexpliquer") : taux < 75 ? t("Fragile") : t("Compris")}
                  </p>
                )}
              </div>
              {taux === null ? null : (
                <div className="mt-2 flex items-center gap-3">
                  <div aria-hidden="true" className="h-3 flex-1 overflow-hidden rounded-full bg-indigo-100">
                    <div className="h-full rounded-r-full bg-indigo-600" style={{ width: `${taux}%` }} />
                  </div>
                  <p className="w-24 text-right font-semibold tabular-nums text-slate-900">{t("{0} % juste", taux)}</p>
                </div>
              )}
              <p className="mt-2 break-words text-slate-800">
                {t("Bonne réponse :")}{" "}<strong><TexteEnLigne texte={q.choix[q.bonne - 1]} /></strong>
              </p>
              {pire ? (
                <p className="break-words text-slate-800">
                  {t("Erreur la plus fréquente :")}{" "}<strong><TexteEnLigne texte={q.choix[pire.i]} /></strong>{" "}{t("({0} élève{1})", pire.n, pire.n > 1 ? "s" : "")}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
      {quiz.publie_le ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">{t("Résultat de chaque élève")}</summary>
          <ul className="grid gap-2 sm:grid-cols-2">
            {[...rendues].sort((a, b) => (a.bonnes ?? 0) - (b.bonnes ?? 0)).map((e) => (
              <li className="flex justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-900" key={e.eleve_id}>
                {nom(e)}
                <strong className="tabular-nums">
                  {t("{0} sur {1}", e.bonnes, total)}
                </strong>
              </li>
            ))}
          </ul>
          {absents.length ? (
            <p className="mt-3 text-sm text-slate-700">{t("Pas encore répondu : {0}", absents.map(nom).join(", "))}</p>
          ) : null}
        </details>
      ) : null}
    </>
  );
}
