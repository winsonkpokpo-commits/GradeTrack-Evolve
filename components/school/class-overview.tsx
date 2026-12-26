"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { CheckCircle2, PenLine, UsersRound } from "lucide-react";

import { BoutonBilan } from "@/components/school/bouton-bilan";
import { GraphesClasse } from "@/components/school/graphes-classe";
import { Barres, GrandeMoyenne } from "@/components/ui/barres";
import type { EleveClasse, MaquetteItem, NoteOfficielle, TrimestreClasse } from "@/lib/api/ecole";
import { fetchMoyennesClasse, type MoyenneEleve, type MoyennesClasse } from "@/lib/api/moyennes";
import { afficherMoyenne, afficherRang, decrireAnomalie, periodeEnCours, sousLeSeuil } from "@/lib/classe/moyennes";
import { SEUIL_MOYENNE } from "@/lib/classe/synthese";
import { parLocale } from "@/lib/langue/formats";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";

const sur20 = (t: Traducteur, valeur: number | null) => (valeur === null ? "—" : `${afficherMoyenne(valeur, t)}/20`);
const nomComplet = (t: Traducteur, e: MoyenneEleve) => [e.prenom, e.nom].filter(Boolean).join(" ") || t("Élève");

function moyenneDe(valeurs: number[]): number | null {
  return valeurs.length ? valeurs.reduce((a, b) => a + b, 0) / valeurs.length : null;
}

/** Vue d'ensemble de la classe : moyennes officielles, rangs et ce qui manque pour les rendre définitives. */
export function ClassOverview({
  classeId,
  eleves,
  maquette,
  trimestres,
  notes,
  onSaisir,
}: {
  classeId: string;
  eleves: EleveClasse[];
  maquette: MaquetteItem[];
  trimestres: TrimestreClasse[];
  /** Sert à la courbe mois par mois ; les moyennes viennent de l'API. */
  notes: NoteOfficielle[];
  /** Ouvre l'onglet de saisie des notes. */
  onSaisir?: () => void;
}) {
  const t = useT();
  const id = useId();
  // Au départ, la période en cours : c'est celle que le professeur remplit.
  const [rang, setRang] = useState<number | null>(() =>
    periodeEnCours(trimestres, new Date().toISOString().slice(0, 10)),
  );
  const [donnees, setDonnees] = useState<MoyennesClasse | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [relance, setRelance] = useState(0);

  useEffect(() => {
    let actif = true;
    // Pas d'anciens chiffres sous une nouvelle période.
    setDonnees(null);
    setErreur(null);
    fetchMoyennesClasse(classeId, rang)
      .then((resultat) => actif && setDonnees(resultat))
      .catch(
        (cause) => actif && setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.")),
      );
    return () => {
      actif = false;
    };
  }, [classeId, rang, relance, t]);

  const notesPeriode = useMemo(() => {
    if (rang === null) return notes;
    const ids = new Set(donnees?.periodes.filter((p) => p.rang === rang).map((p) => p.trimestre_id));
    return notes.filter((n) => n.trimestre_id !== null && ids.has(n.trimestre_id));
  }, [notes, donnees, rang]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-6">
        <div>
          <h2 className="text-3xl font-bold sm:text-4xl">{t("Moyennes officielles")}</h2>
          <p className="max-w-prose text-sm text-slate-600">
            {rang === null
              ? donnees?.calendrier === "semestre"
                ? t("Année : (1er semestre + 2 × 2e semestre) / 3.")
                : t("Année : moyenne des trois trimestres.")
              : t("Matière : (moyenne des interrogations + devoir + composition) / 3, ou / 4 avec deux devoirs. Seules les évaluations publiées comptent.")}
          </p>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={`${id}-periode`}>
            {t("Période")}
          </label>
          <select
            className={champ}
            id={`${id}-periode`}
            onChange={(event) => setRang(event.target.value ? Number(event.target.value) : null)}
            value={rang ?? ""}
          >
            <option value="">{t("Année")}</option>
            {(donnees?.periodes ?? (rang ? [{ rang, nom: t("Période en cours"), trimestre_id: "" }] : [])).map((p) => (
              <option key={`${p.rang}-${p.trimestre_id}`} value={p.rang}>
                {t(p.nom)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {erreur ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
          <p>{t(erreur)}</p>
          <button
            className="mt-3 min-h-11 rounded-xl border border-rose-300 bg-white px-4 py-2 font-semibold"
            onClick={() => setRelance((n) => n + 1)}
            type="button"
          >
            {t("Réessayer")}
          </button>
        </div>
      ) : donnees ? (
        <Contenu
          classeId={classeId}
          donnees={donnees}
          eleves={eleves}
          key={rang ?? 0}
          maquette={maquette}
          notes={notesPeriode}
          onSaisir={onSaisir}
          rang={rang}
        />
      ) : (
        <p className="text-sm text-slate-600" role="status">
          {t("Calcul des moyennes…")}
        </p>
      )}
    </div>
  );
}

function Contenu({
  classeId,
  donnees,
  rang,
  eleves,
  maquette,
  notes,
  onSaisir,
}: {
  classeId: string;
  donnees: MoyennesClasse;
  rang: number | null;
  eleves: EleveClasse[];
  maquette: MaquetteItem[];
  notes: NoteOfficielle[];
  onSaisir?: () => void;
}) {
  const t = useT();
  const classes = donnees.eleves.filter((e) => e.moyenne !== null);
  const provisoires = classes.filter((e) => e.etat === "provisoire").length;
  const aAccompagner = classes.filter((e) => sousLeSeuil(e.moyenne, SEUIL_MOYENNE)).reverse();
  const matieresNotees = donnees.matieres.filter((m) => m.moyenne !== null);
  const nomMatiere = new Map(donnees.matieres.map((m) => [m.matiere_id, m.nom]));

  const manques = <Anomalies donnees={donnees} onSaisir={onSaisir} rang={rang} />;

  return (
    <>
      {classes.length === 0 ? (
        <>
          {manques}
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <UsersRound aria-hidden="true" className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-2 text-sm font-semibold text-slate-800">{t("Pas encore de moyenne sur cette période")}</p>
            <p className="mt-1 text-sm text-slate-600">
              {t("Une moyenne apparaît dès qu’une matière a une interrogation, un devoir et une composition publiés.")}
            </p>
          </div>
        </>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
            <section className="rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
              <h3 className="font-titre text-2xl font-bold">{t("Moyenne de la classe")}</h3>
              <div className="mt-2">
                <GrandeMoyenne valeur={moyenneDe(classes.map((e) => e.moyenne as number)) ?? 0} />
              </div>
              <p className="mt-1 text-indigo-50">
                {t("{0} moyenne{1} définitive{2} sur {3}{4}", classes.length - provisoires, classes.length - provisoires > 1 ? "s" : "", classes.length - provisoires > 1 ? "s" : "", donnees.eleves.length, donnees.eleves.length > classes.length
                  ? t(", {0} élève{1} encore sans moyenne", donnees.eleves.length - classes.length, donnees.eleves.length - classes.length > 1 ? "s" : "")
                  : "")}
              </p>
              <div className="mt-6">
                <Barres
                  lignes={matieresNotees.map((m) => ({
                    cle: m.matiere_id,
                    nom: t(m.nom),
                    valeur: m.moyenne as number,
                    detail: t("Coef. {0}, de {1} à {2}, {3} sur {4} sous {5}", nombre(t).format(m.coefficient), afficherMoyenne(m.min, t), afficherMoyenne(m.max, t), m.nb_sous_moyenne, m.nb_eleves, SEUIL_MOYENNE),
                  }))}
                />
              </div>
            </section>

            <div className="space-y-4">
              {manques}
              <section className="rounded-3xl bg-terre p-5 sm:p-7">
                <h3 className="font-titre text-2xl font-bold">{t("Élèves à accompagner")}</h3>
                {aAccompagner.length === 0 ? (
                  <p className="mt-3">{t("Aucun élève n’est sous {0} de moyenne générale sur cette période.", SEUIL_MOYENNE)}</p>
                ) : (
                  <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">
                    {aAccompagner.map((eleve) => {
                      const faible = eleve.matieres
                        .filter((m) => m.moyenne !== null)
                        .sort((a, b) => (a.moyenne as number) - (b.moyenne as number))[0];
                      return (
                        <li className="flex items-start justify-between gap-3 py-2.5" key={eleve.eleve_id}>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-slate-900">{nomComplet(t, eleve)}</p>
                            {faible ? (
                              <p className="text-xs text-slate-600">
                                {t("Point faible : {0} ({1})", t(nomMatiere.get(faible.matiere_id) ?? "Matière"), sur20(t, faible.moyenne))}
                              </p>
                            ) : null}
                          </div>
                          <p className="shrink-0 text-sm font-semibold tabular-nums text-red-800">
                            {sur20(t, eleve.moyenne)}
                          </p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            </div>
          </div>
          <Classement classeId={classeId} donnees={donnees} rang={rang} />
          <GraphesClasse
            eleves={eleves}
            maquette={maquette}
            notes={notes}
            syntheses={classes.map((e) => ({ moyenneGenerale: e.moyenne }))}
          />
        </>
      )}
    </>
  );
}

function Anomalies({
  donnees,
  rang,
  onSaisir,
}: {
  donnees: MoyennesClasse;
  rang: number | null;
  onSaisir?: () => void;
}) {
  const t = useT();
  const { anomalies, notes_isolees: isolees, periodes } = donnees;
  const nomPeriode = (r: number) => periodes.find((p) => p.rang === r)?.nom ?? `Période ${r}`;
  if (donnees.matieres.length === 0) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        {donnees.eleves.length === 0
          ? t("Aucun élève dans la classe pour l’instant : les moyennes apparaîtront ici.")
          : t("Aucune moyenne possible : ajoutez les matières et leurs coefficients dans « Réglages ».")}
      </p>
    );
  }
  return (
    <section aria-label={t("À compléter avant le bulletin")} className="space-y-3">
      {anomalies.length > 0 ? (
        <div className="rounded-3xl bg-sable p-5 sm:p-7">
          <h3 className="font-titre text-2xl font-bold">{t("À compléter avant le bulletin ({0})", anomalies.length)}</h3>
          <p className="mt-1 text-sm">
            {t("Ces matières n’ont pas encore de moyenne officielle. Sans elles, les moyennes générales et les rangs sont provisoires.")}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {anomalies.map((a) => (
              <li key={`${a.rang}-${a.matiere_id}`}>
                <strong className="font-semibold">
                  {t(a.matiere)}{rang === null ? ` (${t(nomPeriode(a.rang))})` : ""}</strong>
                {t(" : ")}
                {decrireAnomalie(a, t)}
              </li>
            ))}
          </ul>
          {onSaisir ? (
            <button
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              onClick={onSaisir}
              type="button"
            >
              <PenLine aria-hidden="true" className="h-4 w-4" />
              {t("Ouvrir les évaluations")}
            </button>
          ) : null}
        </div>
      ) : rang !== null && donnees.eleves.some((e) => e.etat === "complete") ? (
        <p className="flex items-center gap-2 rounded-3xl bg-sauge p-5 font-medium">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          {t("Toutes les matières sont complètes : les moyennes de cette période sont définitives.")}
        </p>
      ) : null}
      {isolees > 0 ? (
        <p className="text-sm text-slate-600">
          {t("{0} note{1} avant les évaluations ne compte{2} pas ici : on ne sait pas si c’était une interrogation, un devoir ou une composition.", isolees, isolees > 1 ? t("s saisies") : t(" saisie"), isolees > 1 ? "nt" : "")}
        </p>
      ) : null}
    </section>
  );
}

function Classement({ classeId, donnees, rang }: { classeId: string; donnees: MoyennesClasse; rang: number | null }) {
  const t = useT();
  const id = useId();
  const [matiereId, setMatiereId] = useState("");
  const matiere = donnees.matieres.find((m) => m.matiere_id === matiereId);
  const lignes = donnees.eleves
    .flatMap((eleve) => {
      const detail = matiereId ? eleve.matieres.find((m) => m.matiere_id === matiereId) : undefined;
      return matiereId && !detail ? [] : [{ eleve, detail, resultat: detail ?? eleve }];
    })
    .sort((a, b) => (a.resultat.rang ?? Infinity) - (b.resultat.rang ?? Infinity) || 0);
  const composantes = Boolean(matiere) && rang !== null;

  return (
    <section className={carte}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h3 className="font-titre text-2xl font-bold" id={`${id}-titre`}>
          {t("Classement : {0}", matiere ? matiere.nom : t("moyenne générale"))}
        </h3>
        <div className="w-full sm:w-auto">
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={`${id}-matiere`}>
            {t("Moyenne affichée")}
          </label>
          <select
            className={`${champ} w-full`}
            id={`${id}-matiere`}
            onChange={(event) => setMatiereId(event.target.value)}
            value={matiereId}
          >
            <option value="">{t("Moyenne générale")}</option>
            {donnees.matieres.map((m) => (
              <option key={m.matiere_id} value={m.matiere_id}>
                {t(m.nom)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div
        aria-labelledby={`${id}-titre`}
        className="tableau-classes mt-4 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
        role="region"
        tabIndex={0}
      >
        <table>
          <caption className="sr-only">{t("Rang et moyenne de chaque élève")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Élève")}</th>
              <th scope="col">{t("Rang")}</th>
              {composantes ? (
                <>
                  <th scope="col">{t("Interrogations")}</th>
                  <th scope="col">{t("Devoirs")}</th>
                  <th scope="col">{t("Composition")}</th>
                </>
              ) : null}
              <th scope="col">{t("Moyenne")}</th>
              <th scope="col">
                <span className="sr-only">{t("Bilan")}</span>
              </th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {lignes.map(({ eleve, detail, resultat }) => (
              <tr key={eleve.eleve_id}>
                <th scope="row">{nomComplet(t, eleve)}</th>
                <td data-label={t("Rang")}>{afficherRang(resultat.rang, resultat.ex_aequo, t)}</td>
                {composantes ? (
                  <>
                    <td data-label={t("Interros")}>{afficherMoyenne(detail?.interrogations, t)}</td>
                    <td data-label={t("Devoirs")}>
                      {detail?.devoirs.length ? detail.devoirs.map((n) => afficherMoyenne(n, t)).join(" · ") : "—"}
                    </td>
                    <td data-label={t("Compo")}>{afficherMoyenne(detail?.composition, t)}</td>
                  </>
                ) : null}
                <td data-label={t("Moyenne")}>
                  <div>
                    {resultat.moyenne !== null ? (
                      <span className="font-semibold text-slate-900">{afficherMoyenne(resultat.moyenne, t)}</span>
                    ) : (
                      <span className="text-slate-600">{resultat.etat === "dispense" ? t("Dispensé") : t("Incomplète")}</span>
                    )}{" "}
                    {resultat.etat === "provisoire" ? (
                      <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
                        {t("provisoire")}
                      </span>
                    ) : null}
                  </div>
                </td>
                <td>
                  <BoutonBilan classeId={classeId} eleveId={eleve.eleve_id} nom={nomComplet(t, eleve)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
