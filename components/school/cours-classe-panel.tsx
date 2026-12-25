"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCircle2, PenLine, Send, Sparkles, Trash2 } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonErreur, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import {
  corrigerCours,
  envoyerCours,
  fetchCours,
  preparerCours,
  type ContenuCours,
  type CoursClasse,
} from "@/lib/api/cours";
import { Eureka } from "@/components/ui/personnages";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const bloc = "rounded-3xl bg-indigo-50 p-5 sm:p-7";
const ligne = "flex items-start gap-3 rounded-2xl bg-white p-3";
const zone =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 [field-sizing:content]";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");
const pluriel = (t: Traducteur, n: number, mot: string) => `${n} ${t(n > 1 ? `${mot}s` : mot)}`;

type Liste = "points" | "termes" | "questions" | "fiches" | "quiz";

/**
 * Le cours préparé par l'IA, tel que le professeur le relit : il corrige, retire, puis envoie.
 * `preparer` : la préparation démarre toute seule.
 */
export function CoursClassePanel({
  documentId,
  preparer = false,
  onFermer,
}: {
  documentId: string;
  preparer?: boolean;
  onFermer: () => void;
}) {
  const t = useT();
  const [donnees, setDonnees] = useState<CoursClasse | null>(null);
  const [correction, setCorrection] = useState<ContenuCours | null>(null);
  const [etat, setEtat] = useState<"preparation" | "envoi" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  // Une seule préparation automatique, même si React monte deux fois.
  const lance = useRef(false);

  const agir = useCallback(async (type: "preparation" | "envoi", action: () => Promise<void>) => {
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
  }, [t]);

  const lancer = useCallback(
    () =>
      agir("preparation", async () => {
        setDonnees(await preparerCours(documentId));
        setStatut(t("C’est prêt. Relisez avant d’envoyer."));
      }), [agir, documentId, t],
  );

  const charger = useCallback(async () => {
    setErreur(null);
    try {
      const lu = await fetchCours(documentId);
      setDonnees(lu);
      if (preparer && !lu.cours && !lance.current) {
        lance.current = true;
        await lancer();
      }
    } catch (cause) {
      setErreur(message(t, cause));
    }
  }, [documentId, lancer, preparer, t]);

  useEffect(() => {
    void charger();
  }, [charger]);
  const pret = donnees !== null;
  useEffect(() => {
    if (pret) titre.current?.focus();
  }, [pret]);

  function fermer() {
    if (correction && !window.confirm(t("Quitter sans enregistrer vos corrections ?"))) return;
    onFermer();
  }

  const retour = (
    <>
      <p className="font-semibold text-emerald-800 empty:hidden" role="status">
        {statut}
      </p>
      {erreur ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
          <p>{t(erreur)}</p>
          {donnees ? null : (
            <button className={`mt-3 ${boutonErreur}`} onClick={() => void charger()} type="button">
              {t("Réessayer")}
            </button>
          )}
        </div>
      ) : null}
    </>
  );
  const boutonRetour = (
    <button className={boutonNeutre} onClick={fermer} type="button">
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
      {t("Cahier de texte")}
    </button>
  );

  if (!donnees) {
    return (
      <section className="space-y-4">
        {boutonRetour}
        {retour}
        {erreur ? null : <p role="status">{t("Chargement du cours…")}</p>}
      </section>
    );
  }

  const cours = correction ?? donnees.cours;
  const occupe = etat !== null;
  const changer = (plus: Partial<ContenuCours>) => setCorrection((c) => c && { ...c, ...plus });
  const retirer = (liste: Liste, n: number) =>
    setCorrection((c) => c && { ...c, [liste]: (c[liste] as unknown[]).filter((_, i) => i !== n) });
  const modifier = <L extends "points" | "termes" | "fiches">(liste: L, n: number, plus: Partial<ContenuCours[L][number]>) =>
    setCorrection((c) => c && { ...c, [liste]: c[liste].map((x, i) => (i === n ? { ...x, ...plus } : x)) });

  /** Du texte à lire ou, en correction, un champ. */
  const texte = (label: string, valeur: string, max: number, onChange: (v: string) => void, classe = "") =>
    correction ? (
      <textarea
        aria-label={label}
        className={zone}
        maxLength={max}
        onChange={(event) => onChange(event.target.value)}
        required
        rows={1}
        value={valeur}
      />
    ) : (
      <span className={`block whitespace-pre-line break-words ${classe}`}><TexteEnLigne texte={valeur} /></span>
    );
  const poubelle = (liste: Liste, n: number, sujet: string) =>
    correction ? (
      <button
        aria-label={t("Retirer {0} {1}", sujet, n + 1)}
        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-red-800 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        onClick={() => retirer(liste, n)}
        type="button"
      >
        <Trash2 aria-hidden="true" className="h-5 w-5" />
      </button>
    ) : null;

  const enregistrer = () =>
    agir("envoi", async () => {
      if (!correction) return;
      await corrigerCours(documentId, correction);
      setDonnees({ ...donnees, cours: correction });
      setCorrection(null);
      setStatut(t("Corrections enregistrées."));
    });
  const envoyer = () =>
    agir("envoi", async () => {
      await envoyerCours(documentId);
      setDonnees({ ...donnees, publie_le: new Date().toISOString() });
      setStatut(t("Envoyé : les élèves le voient dans leurs carnets."));
    });
  const refaire = () => {
    const question = donnees.publie_le
      ? t("Refaire la préparation ? Vos corrections seront perdues, et les élèves ne verront plus ce cours avant un nouvel envoi.")
      : t("Refaire la préparation ? Vos corrections seront perdues.");
    if (window.confirm(question)) void lancer();
  };

  return (
    <div className="space-y-4">
      {boutonRetour}
      <header className="flex items-center gap-3">
        <PastilleMatiere nom={donnees.matiere} />
        <div className="min-w-0">
          <h2 className="break-words text-2xl font-bold focus:outline-none" ref={titre} tabIndex={-1}>
            {donnees.titre}
          </h2>
          <p>{t(donnees.matiere)}</p>
        </div>
      </header>
      {retour}

      {etat === "preparation" ? (
        <section className="flex items-center gap-4 rounded-3xl bg-indigo-900 p-5 text-white sm:p-7" role="status">
          <span className="rounded-2xl bg-indigo-50 p-2">
            <Eureka active className="w-14" visage />
          </span>
          <div>
            <p className="font-titre text-xl font-bold">{t("Eureka lit votre cours…")}</p>
            <p>{t("Le résumé, les fiches et le quiz arrivent. Restez sur cette page.")}</p>
          </div>
        </section>
      ) : !cours ? (
        <section className={bloc}>
          <p className="max-w-prose">
            {donnees.contenu
              ? t("Eureka lit ce cours une seule fois et en tire un résumé, des fiches et un quiz pour toute la classe. Vous relisez avant d’envoyer.")
              : t("Un lien ne peut pas être préparé : partagez le texte du cours.")}
          </p>
          {donnees.modifiable && donnees.contenu ? (
            <button className={`mt-4 ${boutonPrincipal}`} disabled={occupe} onClick={() => void lancer()} type="button">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              {t("Préparer avec Eureka")}
            </button>
          ) : null}
        </section>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void enregistrer();
          }}
        >
          <section className={correction ? bloc : "rounded-3xl bg-indigo-900 p-5 text-white sm:p-7"}>
            <h3 className="mb-3 text-2xl font-bold">{t("En bref")}</h3>
            {texte(t("Résumé"), cours.resume, 2000, (v) => changer({ resume: v }), "max-w-prose text-lg leading-8")}
          </section>

          <div className="grid items-start gap-4 lg:grid-cols-2">
            {cours.points.length ? (
              <section className={bloc}>
                <h3 className="text-2xl font-bold">{t("{0} à retenir", pluriel(t, cours.points.length, "point"))}</h3>
                <ol className="mt-3 space-y-2">
                  {cours.points.map((p, n) => (
                    <li className={ligne} key={n}>
                      <span
                        aria-hidden="true"
                        className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-900 text-sm font-bold text-white"
                      >
                        {n + 1}
                      </span>
                      <div className="min-w-0 flex-1 leading-7">
                        {texte(t("Point {0}", n + 1), p.texte, 500, (v) => modifier("points", n, { texte: v }))}
                      </div>
                      {poubelle("points", n, t("le point"))}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            {cours.termes.length ? (
              <section className={bloc}>
                <h3 className="text-2xl font-bold">{t("{0} à connaître", pluriel(t, cours.termes.length, "mot"))}</h3>
                <ul className="mt-3 space-y-2">
                  {cours.termes.map((terme, n) => (
                    <li className={ligne} key={n}>
                      <div className="min-w-0 flex-1 space-y-1 leading-7">
                        {texte(t("Mot {0}", n + 1), terme.terme, 120, (v) => modifier("termes", n, { terme: v }), "font-bold")}
                        {texte(t("Définition {0}", n + 1), terme.definition, 500, (v) => modifier("termes", n, { definition: v }))}
                      </div>
                      {poubelle("termes", n, t("le mot"))}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          {cours.fiches.length ? (
            <section className={bloc}>
              <h3 className="text-2xl font-bold">{pluriel(t, cours.fiches.length, "fiche")}</h3>
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {cours.fiches.map((f, n) => (
                  <li className={ligne} key={n}>
                    <div className="min-w-0 flex-1 space-y-1 leading-7">
                      {texte(t("Question de la fiche {0}", n + 1), f.recto, 1000, (v) => modifier("fiches", n, { recto: v }), "font-bold")}
                      {texte(t("Réponse de la fiche {0}", n + 1), f.verso, 2000, (v) => modifier("fiches", n, { verso: v }))}
                    </div>
                    {poubelle("fiches", n, t("la fiche"))}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {cours.quiz.length ? (
            <section className={bloc}>
              <h3 className="text-2xl font-bold">{t("{0} de quiz", pluriel(t, cours.quiz.length, "question"))}</h3>
              <ol className="mt-3 grid items-start gap-3 md:grid-cols-2">
                {cours.quiz.map((q, n) => (
                  <li className={ligne} key={`${n}-${q.enonce}`}>
                    <div className="min-w-0 flex-1 break-words">
                      <p className="font-bold"><TexteEnLigne texte={q.enonce} /></p>
                      <ul className="mt-2 space-y-1">
                        {(q.type === "qcm" ? q.choix : q.type === "vrai_faux" ? ["vrai", "faux"] : q.reponses_acceptees).map((c) => {
                          const bonne = q.reponses_acceptees.includes(c);
                          return (
                            <li
                              className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${bonne ? "bg-sauge font-semibold" : "bg-slate-50"}`}
                              key={c}
                            >
                              {bonne ? <Check aria-label={t("Bonne réponse")} className="h-4 w-4 shrink-0" strokeWidth={3} /> : null}
                              <span className="inline-block min-w-0 first-letter:uppercase"><TexteEnLigne texte={c} /></span>
                            </li>
                          );
                        })}
                      </ul>
                      {q.explication ? <p className="mt-2 text-sm"><TexteEnLigne texte={q.explication} /></p> : null}
                    </div>
                    {poubelle("quiz", n, t("la question"))}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {cours.questions.length ? (
            <section className="rounded-3xl bg-sauge p-5 sm:p-7">
              <h3 className="text-2xl font-bold">{t("Questions que l’élève pourra poser à Eureka")}</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {cours.questions.map((q, n) => (
                  <li className="flex items-center gap-1 rounded-2xl bg-white px-4 py-2 font-semibold text-indigo-900" key={q}>
                    <span className="min-w-0 break-words"><TexteEnLigne texte={q} /></span>
                    {poubelle("questions", n, t("la question à poser"))}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {!cours.fiches.length && !cours.quiz.length && !correction ? (
            <p className="rounded-2xl bg-sable p-4">
              {t("Ce cours n’a ni fiche ni quiz. Vous pouvez l’envoyer ainsi, ou refaire la préparation.")}
            </p>
          ) : null}

          {donnees.modifiable ? (
            <div className="sticky bottom-3 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-300 bg-white p-2">
              {correction ? (
                <>
                  <button className={boutonPrincipal} disabled={occupe} type="submit">
                    <Check aria-hidden="true" className="h-4 w-4" />
                    {t("Enregistrer")}
                  </button>
                  <button className={boutonNeutre} disabled={occupe} onClick={() => setCorrection(null)} type="button">
                    {t("Annuler")}
                  </button>
                </>
              ) : (
                <>
                  {donnees.publie_le ? (
                    <p className="flex items-center gap-2 px-2 text-sm font-semibold text-emerald-800">
                      <CheckCircle2 aria-hidden="true" className="h-5 w-5" />
                      {t("Envoyé")}
                    </p>
                  ) : (
                    <button className={boutonPrincipal} disabled={occupe} onClick={() => void envoyer()} type="button">
                      <Send aria-hidden="true" className="h-4 w-4" />
                      {t("Envoyer à la classe")}
                    </button>
                  )}
                  <button
                    className={boutonNeutre}
                    disabled={occupe}
                    onClick={() => {
                      setStatut(null);
                      setCorrection(donnees.cours);
                    }}
                    type="button"
                  >
                    <PenLine aria-hidden="true" className="h-4 w-4" />
                    {t("Corriger")}
                  </button>
                </>
              )}
            </div>
          ) : null}
          {donnees.modifiable && !correction ? (
            <button className={boutonNeutre} disabled={occupe} onClick={refaire} type="button">
              <Sparkles aria-hidden="true" className="h-4 w-4" />
              {t("Refaire la préparation")}
            </button>
          ) : null}
          {donnees.publie_le && correction ? (
            <p className="text-sm">{t("Les élèves qui ont déjà ajouté ce cours gardent leur version.")}</p>
          ) : null}
        </form>
      )}
    </div>
  );
}
