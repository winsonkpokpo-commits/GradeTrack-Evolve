"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, Check, CircleCheck, PenLine, Plus, Send, Sparkles, Trash2, TriangleAlert } from "lucide-react";

import { BILANS, NIVEAUX, Pastille } from "@/components/carnet/exercices-panel";
import { Destinataires, type ClasseCible } from "@/components/school/destinataires";
import { APPARENCE_NIVEAU } from "@/components/school/niveaux-exercice";
import { PastilleMatiere, styleMatiere } from "@/components/school/pastille-matiere";
import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { Onglets } from "@/components/ui/onglets";
import { Eureka } from "@/components/ui/personnages";
import { TexteEnLigne, TexteRiche } from "@/components/ui/texte-riche";
import { fetchCahier, type Cahier } from "@/lib/api/cahier";
import {
  enregistrerExercice,
  envoyerExercice,
  fetchExerciceClasse,
  fetchExercicesClasse,
  NIVEAUX_EXERCICE,
  proposerExercice,
  supprimerExerciceClasse,
  type ExerciceClasse,
  type ExerciceResume,
  type NiveauExercice,
  type NiveauxClasse,
  type QuestionClasse,
  type VersionClasse,
} from "@/lib/api/exercices-classe";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const zone = `${champ} max-h-96 [field-sizing:content]`;
const etiquette = "mb-1 block text-sm font-medium text-slate-700";
// Mêmes bornes que l'API.
const COURS_MIN = 80;
const COURS_MAX = 12_000;
const QUESTIONS_MAX = 8;

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

const questionVide = (): QuestionClasse => ({ enonce: "", indices: [], corrige: "", reponse: "", confirmee: null });
const versionVide = (): VersionClasse => ({ enonce: "", questions: [questionVide()] });
const complete = (v: VersionClasse) =>
  Boolean(v.enonce.trim()) &&
  v.questions.length > 0 &&
  v.questions.every((q) => q.enonce.trim() && q.corrige.trim() && q.reponse.trim());

type Brouillon = { id: string | null; matiere: string; titre: string; niveaux: NiveauxClasse | null };

/** Le même exercice en trois niveaux : Eureka propose, le professeur relit chaque niveau, puis envoie. */
export function ExercicesClassePanel({ classe, classeId }: { classe: ClasseCible; classeId: string }) {
  const t = useT();
  const [exercices, setExercices] = useState<ExerciceResume[] | null>(null);
  const [cahier, setCahier] = useState<Cahier | null>(null);
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [resultat, setResultat] = useState<ExerciceClasse | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);

  const charger = useCallback(async () => {
    const [liste, lu] = await Promise.all([fetchExercicesClasse(classeId), fetchCahier(classeId)]);
    setExercices(liste);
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

  const ouvrir = (x: ExerciceResume) =>
    agir(async () => {
      const detail = await fetchExerciceClasse(x.id);
      if (detail.publie_le || !detail.modifiable) return setResultat(detail);
      setBrouillon({ id: detail.id, matiere: detail.matiere_id, titre: detail.titre, niveaux: detail.niveaux });
    });

  const enregistrer = (b: Brouillon, envoyer: boolean) =>
    agir(async () => {
      if (!b.niveaux) return;
      // Un indice laissé vide n'est pas un indice.
      const propre = Object.fromEntries(
        NIVEAUX_EXERCICE.map((n) => {
          const v = b.niveaux![n];
          return [n, { ...v, questions: v.questions.map((q) => ({ ...q, indices: q.indices.filter((i) => i.trim()) })) }];
        }),
      ) as NiveauxClasse;
      const { id } = await enregistrerExercice(classeId, b.id, { matiere_id: b.matiere, titre: b.titre.trim(), niveaux: propre });
      // Si l'envoi échoue ensuite, un nouvel essai ne crée pas de doublon.
      setBrouillon({ ...b, id });
      if (envoyer) await envoyerExercice(id);
      setBrouillon(null);
      setStatut(envoyer ? t("Exercice envoyé en {0} : il est en haut de l’accueil de chaque élève.", classe.nom) : t("Brouillon enregistré : les élèves ne le voient pas encore."));
      await charger();
    });

  const retirer = (x: { id: string; titre: string }) => {
    if (!window.confirm(t("Supprimer l’exercice « {0} » ?", x.titre))) return;
    void agir(async () => {
      await supprimerExerciceClasse(x.id);
      setResultat(null);
      setStatut(t("Exercice supprimé."));
      await charger();
    });
  };

  const retour = (
    <>
      <p className="text-sm font-medium text-emerald-800 empty:hidden" role="status">{statut}</p>
      {erreur ? (
        <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : null}
    </>
  );

  if (!exercices || !cahier) {
    return (
      <section className={`${carte} space-y-3`}>
        {retour}
        {erreur ? (
          <button className={boutonNeutre} onClick={demarrer} type="button">{t("Réessayer")}</button>
        ) : (
          <p className="text-sm text-slate-700" role="status">{t("Chargement des exercices…")}</p>
        )}
      </section>
    );
  }

  if (brouillon) {
    return (
      <section className={`${carte} space-y-6`}>
        <Editeur
          brouillon={brouillon}
          cahier={cahier}
          classe={classe}
          classeId={classeId}
          envoi={envoi}
          onAnnuler={() => {
            if (brouillon.niveaux && !window.confirm(t("Fermer sans enregistrer les changements ?"))) return;
            setErreur(null);
            setBrouillon(null);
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
      <section className={`${carte} space-y-5`}>
        <button className={boutonNeutre} onClick={() => setResultat(null)} type="button">
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          {t("Tous les exercices")}
        </button>
        {retour}
        <Resultat exercice={resultat} />
        {resultat.modifiable ? (
          <button className={`${boutonNeutre} !text-rose-800`} disabled={envoi} onClick={() => retirer(resultat)} type="button">
            {t("Supprimer l’exercice")}
          </button>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-labelledby="titre-exercices-classe" className={`${carte} space-y-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold" id="titre-exercices-classe">{t("Exercices en trois niveaux")}</h2>
          <p className="text-slate-700">{t("Un seul exercice, trois niveaux d’aide : toute la classe avance sur la même notion.")}</p>
        </div>
        {cahier.matieres.length ? (
          <button
            className={boutonPrincipal}
            onClick={() => {
              setStatut(null);
              setBrouillon({ id: null, matiere: cahier.matieres[0].matiere_id, titre: "", niveaux: null });
            }}
            type="button"
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t("Nouvel exercice")}
          </button>
        ) : null}
      </div>
      {retour}
      {exercices.length === 0 ? (
        <ul className="grid gap-3 sm:grid-cols-3">
          {NIVEAUX_EXERCICE.map((n) => {
            const { icone: Icone, fond } = APPARENCE_NIVEAU[n];
            return (
              <li className={`flex items-center gap-3 rounded-2xl p-4 font-semibold text-indigo-900 ${fond}`} key={n}>
                <Icone aria-hidden="true" className="h-6 w-6 shrink-0" />
                {t(NIVEAUX[n])}
              </li>
            );
          })}
        </ul>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {exercices.map((x) => {
            const action = x.publie_le || !x.modifiable ? t("Voir le travail des élèves") : t("Relire et envoyer");
            return (
              <li className={`flex flex-col gap-3 rounded-2xl p-4 ${styleMatiere(x.matiere).doux}`} key={x.id}>
                <div className="flex items-start gap-3">
                  <PastilleMatiere nom={x.matiere} />
                  <p className="min-w-0 break-words text-sm">
                    <span className="block font-semibold text-slate-900"><TexteEnLigne texte={x.titre} /></span>
                    <span className="text-slate-700">{t(x.matiere)}</span>
                  </p>
                </div>
                {x.publie_le ? (
                  <label className="text-sm text-slate-900">
                    {t("{0} élève{1} sur {2} l’{3} fait", x.nb_faits, x.nb_faits > 1 ? "s" : "", x.nb_eleves, x.nb_faits > 1 ? t("ont") : t("a"))}
                    <progress className="mt-1 block w-full" max={Math.max(x.nb_eleves, 1)} value={x.nb_faits} />
                  </label>
                ) : (
                  <p className="flex items-center gap-1.5 self-start rounded-lg bg-sable px-2.5 py-1.5 text-sm font-bold text-indigo-900">
                    <PenLine aria-hidden="true" className="h-4 w-4" />
                    {t("Brouillon, les élèves ne le voient pas")}
                  </p>
                )}
                <div className="mt-auto flex flex-wrap gap-2">
                  <button
                    aria-label={t("{0} : {1}", action, x.titre)}
                    className={boutonNeutre}
                    disabled={envoi}
                    onClick={() => void ouvrir(x)}
                    type="button"
                  >
                    {action}
                  </button>
                  {x.modifiable && !x.publie_le ? (
                    <button
                      aria-label={t("Supprimer {0}", x.titre)}
                      className={`${boutonNeutre} !text-rose-800`}
                      disabled={envoi}
                      onClick={() => retirer(x)}
                      type="button"
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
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
  const [attente, setAttente] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [actif, setActif] = useState<NiveauExercice>("bases");
  // Rien ne part avant que les trois niveaux aient été ouverts.
  const [vus, setVus] = useState<NiveauExercice[]>(["bases"]);
  const [aCorriger, setACorriger] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const pret = b.niveaux !== null;
  useEffect(() => titre.current?.focus(), [pret]);

  const textes = cahier.documents.filter((d) => d.contenu && d.contenu.length >= COURS_MIN);

  async function proposer() {
    setAttente(true);
    setErreur(null);
    try {
      const recu = await proposerExercice(classeId, b.matiere, cours.trim());
      setInfo(t("Il vous reste {0} demande{1} à Eureka aujourd’hui.", recu.restantes, recu.restantes > 1 ? "s" : ""));
      onChange((avant) => avant && { ...avant, titre: avant.titre.trim() || recu.titre, niveaux: recu.niveaux });
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setAttente(false);
    }
  }

  const matiere =
    cahier.matieres.length > 1 ? (
      <div>
        <label className={etiquette} htmlFor={`${id}-matiere`}>{t("Matière")}</label>
        <select className={champ} disabled={attente} id={`${id}-matiere`} onChange={(e) => onChange({ ...b, matiere: e.target.value })} value={b.matiere}>
          {cahier.matieres.map((m) => (
            <option key={m.matiere_id} value={m.matiere_id}>{t(m.nom)}</option>
          ))}
        </select>
      </div>
    ) : null;

  if (!b.niveaux) {
    return (
      <>
        <h2 className="text-2xl font-bold outline-none" ref={titre} tabIndex={-1}>{t("De quel cours part l’exercice ?")}</h2>
        {matiere}
        {textes.length ? (
          <div aria-label={t("Vos cours partagés")} className="flex flex-wrap gap-2" role="group">
            {textes.slice(0, 6).map((d) => (
              <button className={boutonNeutre} disabled={attente} key={d.id} onClick={() => setCours((d.contenu ?? "").slice(0, COURS_MAX))} type="button">
                <PastilleMatiere nom={d.matiere} petite />
                {d.titre}
              </button>
            ))}
          </div>
        ) : null}
        <div>
          <label className={etiquette} htmlFor={`${id}-cours`}>
            {t("Texte du cours. N’écrivez aucun nom d’élève : ce texte est envoyé à Eureka.")}
          </label>
          <textarea className={`${zone} min-h-36`} disabled={attente} id={`${id}-cours`} maxLength={COURS_MAX} onChange={(e) => setCours(e.target.value)} value={cours} />
        </div>
        {attente ? (
          <p className="flex items-center gap-3 rounded-2xl bg-indigo-50 p-4" role="status">
            <Eureka active className="w-10" petit />
            {t("Eureka écrit les trois niveaux, puis refait chaque question sans regarder le corrigé. Cela peut prendre une minute.")}
          </p>
        ) : null}
        {erreur ? (
          <p className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            {t(erreur)}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button className={boutonPrincipal} disabled={cours.trim().length < COURS_MIN || attente} onClick={() => void proposer()} type="button">
            <Sparkles aria-hidden="true" className="h-4 w-4" />
            {t("Préparer les trois niveaux")}
          </button>
          <button
            className={boutonNeutre}
            disabled={attente}
            onClick={() => onChange({ ...b, niveaux: { bases: versionVide(), consolider: versionVide(), approfondir: versionVide() } })}
            type="button"
          >
            <PenLine aria-hidden="true" className="h-4 w-4" />
            {t("L’écrire moi-même")}
          </button>
          <button className={boutonNeutre} disabled={attente} onClick={onAnnuler} type="button">{t("Fermer")}</button>
        </div>
      </>
    );
  }

  const niveaux = b.niveaux;
  const version = niveaux[actif];
  const changer = (plus: Partial<VersionClasse>) => onChange({ ...b, niveaux: { ...niveaux, [actif]: { ...version, ...plus } } });
  const modifier = (i: number, plus: Partial<QuestionClasse>) =>
    // Reprise par le professeur : l'avis d'Eureka ne vaut plus.
    changer({ questions: version.questions.map((q, n) => (n === i ? { ...q, ...plus, confirmee: null } : q)) });
  const incomplets = NIVEAUX_EXERCICE.filter((n) => !complete(niveaux[n]));
  const aRelire = NIVEAUX_EXERCICE.filter((n) => !vus.includes(n));
  const complet = b.titre.trim() !== "" && incomplets.length === 0;
  const cle = (i: number | "enonce") => `${actif}-${i}`;

  return (
    <>
      <div>
        <h2 className="text-2xl font-bold outline-none" ref={titre} tabIndex={-1}>{t("Relisez les trois niveaux")}</h2>
        <p className="text-slate-700">{t("Eureka est une IA et peut se tromper : c’est votre relecture qui fait foi.")} {info}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={etiquette} htmlFor={`${id}-titre`}>{t("Titre")}</label>
          <input className={champ} id={`${id}-titre`} maxLength={120} onChange={(e) => onChange({ ...b, titre: e.target.value })} value={b.titre} />
        </div>
        {matiere}
      </div>

      <Onglets
        actif={actif}
        label={t("Niveaux de l’exercice")}
        onChange={(n) => {
          setActif(n);
          setACorriger(null);
          setVus((l) => (l.includes(n) ? l : [...l, n]));
        }}
        onglets={NIVEAUX_EXERCICE.map((n) => ({ id: n, label: t(NIVEAUX[n]), icone: vus.includes(n) ? Check : APPARENCE_NIVEAU[n].icone }))}
        prefixe={`${id}-niveau`}
      />
      <div aria-labelledby={`${id}-niveau-${actif}`} className="space-y-4" role="tabpanel">
        <div className={`rounded-2xl p-4 text-indigo-900 ${APPARENCE_NIVEAU[actif].fond}`}>
          {aCorriger === cle("enonce") || !version.enonce.trim() ? (
            <>
              <label className="mb-1 block text-sm font-semibold" htmlFor={`${id}-situation`}>{t("La situation et toutes les données")}</label>
              <textarea
                className={`${zone} min-h-24`}
                id={`${id}-situation`}
                maxLength={4000}
                onChange={(e) => {
                  setACorriger(cle("enonce"));
                  changer({ enonce: e.target.value });
                }}
                value={version.enonce}
              />
              {version.enonce.trim() ? (
                <button className={`mt-2 ${boutonNeutre}`} onClick={() => setACorriger(null)} type="button">{t("Terminé")}</button>
              ) : null}
            </>
          ) : (
            <>
              <div className="max-w-prose text-lg leading-8"><TexteRiche texte={version.enonce} /></div>
              <button aria-label={t("Corriger la situation")} className={`mt-3 ${boutonNeutre}`} onClick={() => setACorriger(cle("enonce"))} type="button">
                <PenLine aria-hidden="true" className="h-4 w-4" />
                {t("Corriger")}
              </button>
            </>
          )}
        </div>
        <ol className="space-y-4">
          {version.questions.map((q, i) => {
            const vide = !q.enonce.trim() || !q.corrige.trim() || !q.reponse.trim();
            return (
              <li className="rounded-2xl border border-slate-200 p-4" key={`${actif}-${i}`}>
                {vide || aCorriger === cle(i) ? (
                  <Champs
                    numero={i + 1}
                    onChange={(plus) => {
                      setACorriger(cle(i));
                      modifier(i, plus);
                    }}
                    question={q}
                  />
                ) : (
                  <Lecture numero={i + 1} question={q} />
                )}
                <div className="mt-4 flex flex-wrap gap-2">
                  {vide ? null : aCorriger === cle(i) ? (
                    <button className={boutonNeutre} onClick={() => setACorriger(null)} type="button">{t("Terminé")}</button>
                  ) : (
                    <button aria-label={t("Corriger la question {0}", i + 1)} className={boutonNeutre} onClick={() => setACorriger(cle(i))} type="button">
                      <PenLine aria-hidden="true" className="h-4 w-4" />
                      {t("Corriger")}
                    </button>
                  )}
                  {version.questions.length > 1 ? (
                    <button
                      aria-label={t("Retirer la question {0}", i + 1)}
                      className={`${boutonNeutre} !text-rose-800`}
                      onClick={() => {
                        setACorriger(null);
                        changer({ questions: version.questions.filter((_, n) => n !== i) });
                      }}
                      type="button"
                    >
                      {t("Retirer")}
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
        {version.questions.length < QUESTIONS_MAX ? (
          <button className={boutonAction} onClick={() => changer({ questions: [...version.questions, questionVide()] })} type="button">
            <Plus aria-hidden="true" className="h-4 w-4" />
            {t("Ajouter une question")}
          </button>
        ) : null}
      </div>

      <div className="space-y-3 rounded-2xl bg-indigo-50 p-4">
        {incomplets.length ? (
          <p className="text-sm text-slate-900">{t("À compléter : {0}.", incomplets.map((n) => t(NIVEAUX[n])).join(", "))}</p>
        ) : aRelire.length ? (
          <p className="text-sm text-slate-900">{t("À relire avant l’envoi : {0}.", aRelire.map((n) => t(NIVEAUX[n])).join(", "))}</p>
        ) : null}
        {retour}
        <Destinataires classe={classe} />
        <div className="flex flex-wrap gap-2">
          <button
            className={boutonPrincipal}
            disabled={!complet || aRelire.length > 0 || envoi}
            onClick={() => {
              if (window.confirm(t("Envoyer cet exercice en {0} ? Il ne changera plus.", classe.nom))) void onEnregistrer(b, true);
            }}
            type="button"
          >
            <Send aria-hidden="true" className="h-4 w-4" />
            {t("Envoyer en {0}", classe.nom)}
          </button>
          <button className={boutonNeutre} disabled={!complet || envoi} onClick={() => void onEnregistrer(b, false)} type="button">
            {t("Garder en brouillon")}
          </button>
          <button className={boutonNeutre} disabled={envoi} onClick={onAnnuler} type="button">{t("Fermer")}</button>
        </div>
      </div>
    </>
  );
}

function Champs({
  numero,
  question,
  onChange,
}: {
  numero: number;
  question: QuestionClasse;
  onChange: (plus: Partial<QuestionClasse>) => void;
}) {
  const t = useT();
  const id = useId();
  const champs = [
    { cle: "enonce", nom: t("Question {0}", numero), max: 1500 },
    { cle: "corrige", nom: t("Corrigé, étape par étape"), max: 3000 },
    { cle: "reponse", nom: t("Résultat final"), max: 500 },
  ] as const;
  return (
    <div className="space-y-3">
      {champs.map(({ cle, nom, max }) => (
        <div key={cle}>
          <label className={etiquette} htmlFor={`${id}-${cle}`}>{nom}</label>
          <textarea className={zone} id={`${id}-${cle}`} maxLength={max} onChange={(e) => onChange({ [cle]: e.target.value })} rows={1} value={question[cle]} />
        </div>
      ))}
      {question.indices.map((indice, n) => (
        <div key={n}>
          <label className={etiquette} htmlFor={`${id}-indice-${n}`}>{t("Indice {0}", n + 1)}</label>
          <textarea
            className={zone}
            id={`${id}-indice-${n}`}
            maxLength={800}
            onChange={(e) => onChange({ indices: question.indices.map((x, k) => (k === n ? e.target.value : x)) })}
            rows={1}
            value={indice}
          />
        </div>
      ))}
      {question.indices.length < 3 ? (
        <button className={boutonNeutre} onClick={() => onChange({ indices: [...question.indices, ""] })} type="button">
          <Plus aria-hidden="true" className="h-4 w-4" />
          {t("Ajouter un indice")}
        </button>
      ) : null}
    </div>
  );
}

function Lecture({ numero, question: q }: { numero: number; question: QuestionClasse }) {
  const t = useT();
  return (
    <div className="space-y-3 leading-7">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-900 font-bold text-white">{numero}</span>
        <div className="min-w-0 flex-1 pt-1 text-lg">
          <h3 className="sr-only">{t("Question {0}", numero)}</h3>
          <TexteRiche texte={q.enonce} />
        </div>
      </div>
      {q.confirmee === null ? null : (
        <Pastille
          etat={
            q.confirmee
              ? { libelle: "Résultat retrouvé par Eureka", icone: CircleCheck, fond: "bg-sauge" }
              : { libelle: "À vérifier : Eureka n’a pas retrouvé ce résultat", icone: TriangleAlert, fond: "bg-sable" }
          }
        />
      )}
      {q.indices.length ? (
        <ul className="space-y-1 rounded-xl bg-indigo-50 p-3">
          {q.indices.map((indice, n) => (
            <li key={n}><strong>{t("Indice {0}", n + 1)}</strong> <TexteEnLigne texte={indice} /></li>
          ))}
        </ul>
      ) : null}
      <div className="rounded-xl bg-indigo-50 p-3">
        <p className="font-bold">{t("Corrigé")}</p>
        <TexteRiche texte={q.corrige} />
        <p className="mt-2 font-bold">{t("Résultat :")} <TexteEnLigne texte={q.reponse} /></p>
      </div>
    </div>
  );
}

/** Qui a fait quel niveau, puis l'exercice tel qu'il a été envoyé. */
function Resultat({ exercice: x }: { exercice: ExerciceClasse }) {
  const t = useT();
  const id = useId();
  const [actif, setActif] = useState<NiveauExercice>("bases");
  const titre = useRef<HTMLHeadingElement>(null);
  useEffect(() => titre.current?.focus(), []);
  const nom = (e: ExerciceClasse["eleves"][number]) => [e.prenom, e.nom].filter(Boolean).join(" ") || t("Élève");
  const absents = x.eleves.filter((e) => Object.keys(e.bilans).length === 0);
  return (
    <>
      <div className="flex items-center gap-3">
        <PastilleMatiere nom={x.matiere} />
        <h2 className="min-w-0 break-words text-2xl font-bold outline-none" ref={titre} tabIndex={-1}><TexteEnLigne texte={x.titre} /></h2>
      </div>
      <ul className="grid gap-3 lg:grid-cols-3">
        {NIVEAUX_EXERCICE.map((n) => {
          const { icone: Icone, fond } = APPARENCE_NIVEAU[n];
          const faits = x.eleves.filter((e) => e.bilans[n]);
          return (
            <li className={`space-y-3 rounded-2xl p-4 text-indigo-900 ${fond}`} key={n}>
              <h3 className="flex items-center gap-2 text-lg font-bold">
                <Icone aria-hidden="true" className="h-6 w-6" />
                {t(NIVEAUX[n])}
              </h3>
              {faits.length === 0 ? <p className="text-sm">{t("Personne pour l’instant.")}</p> : null}
              {(["a_refaire", "reussi"] as const).map((bilan) => {
                const eleves = faits.filter((e) => e.bilans[n] === bilan);
                return eleves.length ? (
                  <div className="space-y-1 rounded-xl bg-white p-3 text-sm" key={bilan}>
                    <p className="flex items-center gap-2 font-bold">
                      <Pastille etat={{ ...BILANS[bilan], fond: "bg-white !px-0" }} />
                      {eleves.length}
                    </p>
                    <p>{eleves.map(nom).join(", ")}</p>
                  </div>
                ) : null;
              })}
            </li>
          );
        })}
      </ul>
      {absents.length ? <p className="text-sm text-slate-700">{t("Pas encore fait : {0}", absents.map(nom).join(", "))}</p> : null}
      <details>
        <summary className="min-h-11 cursor-pointer py-2.5 font-semibold text-slate-900">{t("Revoir l’exercice et ses corrigés")}</summary>
        <div className="space-y-4 pt-2">
          <Onglets
            actif={actif}
            label={t("Niveaux de l’exercice")}
            onChange={setActif}
            onglets={NIVEAUX_EXERCICE.map((n) => ({ id: n, label: t(NIVEAUX[n]), icone: APPARENCE_NIVEAU[n].icone }))}
            prefixe={`${id}-lecture`}
          />
          <div aria-labelledby={`${id}-lecture-${actif}`} className="space-y-4" role="tabpanel">
            <div className="max-w-prose text-lg leading-8"><TexteRiche texte={x.niveaux[actif].enonce} /></div>
            <ol className="space-y-4">
              {x.niveaux[actif].questions.map((q, i) => (
                <li className="rounded-2xl border border-slate-200 p-4" key={i}><Lecture numero={i + 1} question={q} /></li>
              ))}
            </ol>
          </div>
        </div>
      </details>
    </>
  );
}
