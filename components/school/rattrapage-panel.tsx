"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CircleCheck, PenLine, Send, Sparkles, TriangleAlert } from "lucide-react";

import { Pastille } from "@/components/carnet/exercices-panel";
import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { Eureka } from "@/components/ui/personnages";
import { TexteEnLigne, TexteRiche } from "@/components/ui/texte-riche";
import type { QuizDetail } from "@/lib/api/quiz-classe";
import {
  enregistrerRattrapage,
  envoyerRattrapage,
  fetchRattrapage,
  proposerRattrapage,
  supprimerRattrapage,
  type Etape,
  type Rattrapage,
} from "@/lib/api/rattrapage";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 max-h-96 [field-sizing:content]";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";
// Mêmes règles que l'API.
const SEUIL_COMPRIS = 0.75;
const ETAPES_MAX = 5;

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

const complete = (e: Etape) => {
  const choix = e.choix.map((c) => c.trim().toLowerCase());
  return (
    [e.rappel, e.exemple, e.enonce, e.explication].every((x) => x.trim()) &&
    choix.every(Boolean) &&
    new Set(choix).size === choix.length
  );
};

/** Sous les résultats d'un quiz : la séance qui reprend ce que la classe a raté. */
export function RattrapagePanel({ classeId, quiz }: { classeId: string; quiz: QuizDetail }) {
  const t = useT();
  const [seance, setSeance] = useState<Rattrapage | null>(null);
  const [etapes, setEtapes] = useState<Etape[] | null>(null);
  const [charge, setCharge] = useState(false);
  const [etat, setEtat] = useState<"preparation" | "envoi" | null>(null);
  const [ouverte, setOuverte] = useState<number | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);

  const charger = useCallback(async () => {
    const lue = await fetchRattrapage(quiz.id);
    setSeance(lue);
    setEtapes(lue?.etapes ?? null);
    setCharge(true);
  }, [quiz.id]);
  const demarrer = useCallback(() => {
    setErreur(null);
    charger().catch((cause) => setErreur(message(t, cause)));
  }, [charger, t]);
  useEffect(demarrer, [demarrer]);

  async function agir(type: "preparation" | "envoi", action: () => Promise<void>) {
    setEtat(type);
    setErreur(null);
    setStatut(null);
    try {
      await action();
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setEtat(null);
    }
  }

  const nb = Math.min(
    ETAPES_MAX,
    quiz.questions.filter((q) => q.nb_reponses && q.repartition[q.bonne - 1] / q.nb_reponses < SEUIL_COMPRIS).length,
  );
  const modifiable = quiz.modifiable && (seance?.modifiable ?? true);
  // Rien à reprendre, ou rien à lire pour la direction : pas de bloc vide.
  if (charge && !etapes && (nb === 0 || !modifiable)) return null;

  const preparer = () =>
    agir("preparation", async () => {
      const { etapes: ecrites, restantes } = await proposerRattrapage(classeId, quiz.id);
      setEtapes(ecrites);
      setStatut(t("Il vous reste {0} demande{1} à Eureka aujourd’hui.", restantes, restantes > 1 ? "s" : ""));
      titre.current?.focus();
    });

  const enregistrer = (envoyer: boolean) =>
    agir("envoi", async () => {
      if (!etapes) return;
      await enregistrerRattrapage(quiz.id, etapes);
      if (envoyer) await envoyerRattrapage(quiz.id);
      setOuverte(null);
      setStatut(envoyer ? t("Séance envoyée : chaque élève y trouve ce qu’il a raté.") : t("Brouillon enregistré."));
      await charger();
    });

  const retirer = () => {
    if (!window.confirm(t("Supprimer cette séance de rattrapage ?"))) return;
    void agir("envoi", async () => {
      if (seance) await supprimerRattrapage(quiz.id);
      setSeance(null);
      setEtapes(null);
      setStatut(t("Séance supprimée."));
    });
  };

  const envoyee = Boolean(seance?.publie_le);
  const ratee = (id: string) => quiz.questions.find((q) => q.id === id)?.enonce;
  const changer = (i: number, plus: Partial<Etape>) =>
    // Reprise par le professeur : l'avis d'Eureka ne vaut plus.
    setEtapes((l) => l && l.map((e, n) => (n === i ? { ...e, ...plus, confirmee: null } : e)));

  return (
    <section aria-labelledby="titre-rattrapage" className="space-y-4 rounded-3xl bg-indigo-50 p-5">
      <h3 className="text-xl font-bold text-indigo-900 outline-none" id="titre-rattrapage" ref={titre} tabIndex={-1}>
        {t("Séance de rattrapage")}
      </h3>
      <p className="text-sm font-medium text-emerald-800 empty:hidden" role="status">{statut}</p>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : null}

      {!charge ? (
        erreur ? (
          <button className={boutonNeutre} onClick={demarrer} type="button">{t("Réessayer")}</button>
        ) : (
          <p className="text-sm text-slate-700" role="status">{t("Chargement…")}</p>
        )
      ) : !etapes ? (
        <>
          <p className="max-w-prose">
            {t("{0} question{1} à reprendre. Eureka prépare pour chacune un rappel, un exemple et une nouvelle question. Vous relisez avant l’envoi.", nb, nb > 1 ? "s" : "")}
          </p>
          {etat === "preparation" ? (
            <p className="flex items-center gap-3 rounded-2xl bg-white p-4" role="status">
              <Eureka active className="w-10" petit />
              {t("Eureka prépare la séance. Cela peut prendre une minute.")}
            </p>
          ) : null}
          <button className={boutonPrincipal} disabled={etat !== null} onClick={() => void preparer()} type="button">
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            {t("Préparer la séance")}
          </button>
        </>
      ) : (
        <>
          {envoyee && seance ? (
            <Suivi eleves={seance.eleves} />
          ) : (
            <p className="max-w-prose">{t("Eureka est une IA et peut se tromper : c’est votre relecture qui fait foi.")}</p>
          )}
          <ol className="space-y-4">
            {etapes.map((e, i) => (
              <li className="space-y-4 rounded-2xl bg-white p-4 sm:p-5" key={e.question_id}>
                <h4 className="text-lg font-bold">{t("Étape {0}", i + 1)}</h4>
                {ratee(e.question_id) ? (
                  <p className="text-sm text-slate-700">{t("Question ratée :")} <TexteEnLigne texte={ratee(e.question_id) ?? ""} /></p>
                ) : null}
                {ouverte === i || !complete(e) ? (
                  <Champs
                    etape={e}
                    onChange={(plus) => {
                      setOuverte(i);
                      changer(i, plus);
                    }}
                  />
                ) : (
                  <Lecture etape={e} />
                )}
                {envoyee || !modifiable ? null : (
                  <div className="flex flex-wrap gap-2">
                    {ouverte === i ? (
                      <button className={boutonNeutre} disabled={!complete(e)} onClick={() => setOuverte(null)} type="button">{t("Terminé")}</button>
                    ) : (
                      <button aria-label={t("Corriger l’étape {0}", i + 1)} className={boutonNeutre} onClick={() => setOuverte(i)} type="button">
                        <PenLine aria-hidden="true" className="h-4 w-4" />
                        {t("Corriger")}
                      </button>
                    )}
                    {etapes.length > 1 ? (
                      <button
                        aria-label={t("Retirer l’étape {0}", i + 1)}
                        className={`${boutonNeutre} !text-rose-800`}
                        onClick={() => {
                          setOuverte(null);
                          setEtapes(etapes.filter((_, n) => n !== i));
                        }}
                        type="button"
                      >
                        {t("Retirer")}
                      </button>
                    ) : null}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {modifiable ? (
            <div className="flex flex-wrap gap-2">
              {envoyee ? null : (
                <>
                  <button
                    className={boutonPrincipal}
                    disabled={etat !== null || !etapes.every(complete)}
                    onClick={() => {
                      if (window.confirm(t("Envoyer cette séance aux élèves concernés ? Elle ne changera plus."))) void enregistrer(true);
                    }}
                    type="button"
                  >
                    <Send aria-hidden="true" className="h-4 w-4" />
                    {t("Envoyer aux élèves concernés")}
                  </button>
                  <button className={boutonNeutre} disabled={etat !== null || !etapes.every(complete)} onClick={() => void enregistrer(false)} type="button">
                    {t("Garder en brouillon")}
                  </button>
                </>
              )}
              <button className={`${boutonNeutre} !text-rose-800`} disabled={etat !== null} onClick={retirer} type="button">
                {t("Supprimer la séance")}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

function Suivi({ eleves }: { eleves: Rattrapage["eleves"] }) {
  const t = useT();
  const nom = (e: Rattrapage["eleves"][number]) => [e.prenom, e.nom].filter(Boolean).join(" ") || t("Élève");
  const faits = eleves.filter((e) => e.bonnes !== null);
  const restent = eleves.filter((e) => e.bonnes === null);
  return (
    <div className="space-y-3">
      <label className="block font-semibold text-slate-900">
        {t("{0} élève{1} sur {2} l’{3} fait", faits.length, faits.length > 1 ? "s" : "", eleves.length, faits.length > 1 ? t("ont") : t("a"))}
        <progress className="mt-1 block w-full" max={Math.max(eleves.length, 1)} value={faits.length} />
      </label>
      {faits.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {faits.map((e) => (
            <li className="flex justify-between gap-3 rounded-xl bg-white px-3 py-2 text-sm text-slate-900" key={e.eleve_id}>
              {nom(e)}
              <strong className="tabular-nums">{t("{0} sur {1}", e.bonnes ?? 0, e.total ?? 0)}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      {restent.length ? <p className="text-sm text-slate-700">{t("Pas encore fait : {0}", restent.map(nom).join(", "))}</p> : null}
    </div>
  );
}

function Lecture({ etape: e }: { etape: Etape }) {
  const t = useT();
  return (
    <div className="space-y-3 leading-7">
      <div className="rounded-xl bg-sauge p-3">
        <p className="font-bold">{t("L’idée")}</p>
        <TexteRiche texte={e.rappel} />
      </div>
      <div>
        <p className="font-bold">{t("Un exemple")}</p>
        <TexteRiche texte={e.exemple} />
      </div>
      <div className="space-y-2">
        <p className="font-bold">{t("Nouvelle question")}</p>
        <p className="text-lg"><TexteEnLigne texte={e.enonce} /></p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {e.choix.map((c, i) => (
            <li className={`flex items-center gap-2 rounded-xl p-3 ${i + 1 === e.bonne ? "bg-sauge font-bold" : "bg-indigo-50"}`} key={i}>
              {i + 1 === e.bonne ? <CircleCheck aria-label={t("Bonne réponse")} className="h-5 w-5 shrink-0" role="img" /> : null}
              <span className="min-w-0 break-words"><TexteEnLigne texte={c} /></span>
            </li>
          ))}
        </ul>
        {e.confirmee === null ? null : (
          <Pastille
            etat={
              e.confirmee
                ? { libelle: "Résultat retrouvé par Eureka", icone: CircleCheck, fond: "bg-sauge" }
                : { libelle: "À vérifier : Eureka n’a pas retrouvé ce résultat", icone: TriangleAlert, fond: "bg-sable" }
            }
          />
        )}
        <TexteRiche texte={e.explication} />
      </div>
    </div>
  );
}

function Champs({ etape: e, onChange }: { etape: Etape; onChange: (plus: Partial<Etape>) => void }) {
  const t = useT();
  const id = useId();
  const texte = (cle: "rappel" | "exemple" | "enonce" | "explication", nom: string, max: number) => (
    <div>
      <label className={etiquette} htmlFor={`${id}-${cle}`}>{nom}</label>
      <textarea className={champ} id={`${id}-${cle}`} maxLength={max} onChange={(x) => onChange({ [cle]: x.target.value })} rows={1} value={e[cle]} />
    </div>
  );
  return (
    <div className="space-y-3">
      {texte("rappel", t("L’idée"), 1500)}
      {texte("exemple", t("Un exemple"), 2000)}
      {texte("enonce", t("Nouvelle question"), 500)}
      <fieldset className="space-y-2">
        <legend className={etiquette}>{t("Touchez le cercle de la bonne réponse")}</legend>
        {e.choix.map((c, i) => (
          <div className="flex items-center gap-2" key={i}>
            <input
              aria-label={t("La bonne réponse est le choix {0}", i + 1)}
              checked={e.bonne === i + 1}
              className="h-7 w-7 shrink-0 accent-emerald-700"
              name={`${id}-bonne`}
              onChange={() => onChange({ bonne: i + 1 })}
              type="radio"
            />
            <input
              aria-label={t("Choix {0}", i + 1)}
              className={champ}
              maxLength={200}
              onChange={(x) => onChange({ choix: e.choix.map((y, n) => (n === i ? x.target.value : y)) })}
              value={c}
            />
          </div>
        ))}
      </fieldset>
      {texte("explication", t("Explication de la réponse"), 1000)}
    </div>
  );
}
