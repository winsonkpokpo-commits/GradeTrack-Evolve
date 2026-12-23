"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, PenLine, UsersRound } from "lucide-react";

import { GraphesClasse } from "@/components/school/graphes-classe";
import type { EleveClasse, MaquetteItem, NoteOfficielle, TrimestreClasse } from "@/lib/api/ecole";
import { fetchMoyennesClasse, type MoyenneEleve, type MoyennesClasse } from "@/lib/api/moyennes";
import { afficherMoyenne, afficherRang, decrireAnomalie, periodeEnCours, sousLeSeuil } from "@/lib/classe/moyennes";
import { SEUIL_MOYENNE } from "@/lib/classe/synthese";

const nombre = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const carte = "rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card";
const champ = "min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";

const sur20 = (valeur: number | null) => (valeur === null ? "—" : `${afficherMoyenne(valeur)}/20`);
const nomComplet = (e: MoyenneEleve) => [e.prenom, e.nom].filter(Boolean).join(" ") || "Élève";

function moyenneDe(valeurs: number[]): number | null {
  return valeurs.length ? valeurs.reduce((a, b) => a + b, 0) / valeurs.length : null;
}

function StatTile({ label, valeur, detail }: { label: string; valeur: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="mt-1.5 text-2xl font-bold text-slate-900">{valeur}</dd>
      {detail ? <dd className="mt-0.5 text-sm text-slate-600">{detail}</dd> : null}
    </div>
  );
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
        (cause) => actif && setErreur(cause instanceof Error ? cause.message : "Une erreur inattendue est survenue."),
      );
    return () => {
      actif = false;
    };
  }, [classeId, rang, relance]);

  const notesPeriode = useMemo(() => {
    if (rang === null) return notes;
    const ids = new Set(donnees?.periodes.filter((p) => p.rang === rang).map((p) => p.trimestre_id));
    return notes.filter((n) => n.trimestre_id !== null && ids.has(n.trimestre_id));
  }, [notes, donnees, rang]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">Moyennes officielles</h2>
          <p className="max-w-prose text-sm text-slate-600">
            {rang === null
              ? donnees?.calendrier === "semestre"
                ? "Année : (1er semestre + 2 × 2e semestre) / 3."
                : "Année : moyenne des trois trimestres."
              : "Matière : (moyenne des interrogations + devoir + composition) / 3, ou / 4 avec deux devoirs. Seules les évaluations publiées comptent."}
          </p>
        </div>
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={`${id}-periode`}>
            Période
          </label>
          <select
            className={champ}
            id={`${id}-periode`}
            onChange={(event) => setRang(event.target.value ? Number(event.target.value) : null)}
            value={rang ?? ""}
          >
            <option value="">Année</option>
            {(donnees?.periodes ?? (rang ? [{ rang, nom: "Période en cours", trimestre_id: "" }] : [])).map((p) => (
              <option key={`${p.rang}-${p.trimestre_id}`} value={p.rang}>
                {p.nom}
              </option>
            ))}
          </select>
        </div>
      </div>

      {erreur ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
          <p>{erreur}</p>
          <button
            className="mt-3 min-h-11 rounded-xl border border-rose-300 bg-white px-4 py-2 font-semibold"
            onClick={() => setRelance((n) => n + 1)}
            type="button"
          >
            Réessayer
          </button>
        </div>
      ) : donnees ? (
        <Contenu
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
          Calcul des moyennes…
        </p>
      )}
    </div>
  );
}

function Contenu({
  donnees,
  rang,
  eleves,
  maquette,
  notes,
  onSaisir,
}: {
  donnees: MoyennesClasse;
  rang: number | null;
  eleves: EleveClasse[];
  maquette: MaquetteItem[];
  notes: NoteOfficielle[];
  onSaisir?: () => void;
}) {
  const classes = donnees.eleves.filter((e) => e.moyenne !== null);
  const provisoires = classes.filter((e) => e.etat === "provisoire").length;
  const aAccompagner = classes.filter((e) => sousLeSeuil(e.moyenne, SEUIL_MOYENNE)).reverse();
  const matieresNotees = donnees.matieres.filter((m) => m.moyenne !== null);
  const nomMatiere = new Map(donnees.matieres.map((m) => [m.matiere_id, m.nom]));

  return (
    <>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          detail={provisoires ? "provisoire" : undefined}
          label="Moyenne de la classe"
          valeur={sur20(moyenneDe(classes.map((e) => e.moyenne as number)))}
        />
        <StatTile
          detail={`moyenne générale sous ${SEUIL_MOYENNE}`}
          label="Élèves à accompagner"
          valeur={String(aAccompagner.length)}
        />
        <StatTile
          detail="aucune matière ne leur manque"
          label="Moyennes définitives"
          valeur={`${classes.length - provisoires} / ${donnees.eleves.length}`}
        />
        <StatTile
          detail="aucune matière complète"
          label="Élèves sans moyenne"
          valeur={String(donnees.eleves.length - classes.length)}
        />
      </dl>

      <Anomalies donnees={donnees} onSaisir={onSaisir} rang={rang} />

      {classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
          <UsersRound aria-hidden="true" className="mx-auto h-8 w-8 text-slate-400" />
          <p className="mt-2 text-sm font-semibold text-slate-800">Pas encore de moyenne sur cette période</p>
          <p className="mt-1 text-sm text-slate-600">
            Une moyenne apparaît dès qu’une matière a une interrogation, un devoir et une composition publiés.
          </p>
        </div>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-5">
            <section className={`${carte} lg:col-span-3`}>
              <h3 className="text-sm font-semibold text-slate-900">Moyennes par matière</h3>
              <p className="mt-0.5 text-sm text-slate-600">
                Barre : moyenne de la classe sur 20 ; le trait pointillé marque {SEUIL_MOYENNE}.
              </p>
              <ul className="liste-jauges mt-4 space-y-4">
                {matieresNotees.map((matiere) => {
                  const moyenne = matiere.moyenne as number;
                  return (
                    <li className="jauge-ligne" key={matiere.matiere_id}>
                      <p className="text-sm font-medium text-slate-900">
                        {matiere.nom}
                        <span className="ml-1.5 text-xs font-normal text-slate-600">
                          coef. {nombre.format(matiere.coefficient)}
                        </span>
                      </p>
                      <div aria-hidden="true" className="relative h-2 rounded-full bg-indigo-100">
                        <div className="h-full rounded-full bg-indigo-600" style={{ width: `${(moyenne / 20) * 100}%` }} />
                        <div className="absolute inset-y-[-3px] left-1/2 border-l-[1.5px] border-dashed border-slate-500" />
                      </div>
                      <div className="text-right text-sm">
                        <p className="font-semibold tabular-nums text-slate-900">{sur20(moyenne)}</p>
                        <p className="text-xs tabular-nums text-slate-600">
                          de {afficherMoyenne(matiere.min)} à {afficherMoyenne(matiere.max)}
                          {" · "}
                          {matiere.nb_sous_moyenne}/{matiere.nb_eleves} sous {SEUIL_MOYENNE}
                        </p>
                        {sousLeSeuil(moyenne, SEUIL_MOYENNE) ? (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-red-800">
                            <AlertTriangle aria-hidden="true" className="h-3.5 w-3.5" />
                            Sous la moyenne
                          </p>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className={`${carte} lg:col-span-2`}>
              <h3 className="text-sm font-semibold text-slate-900">Élèves à accompagner</h3>
              {aAccompagner.length === 0 ? (
                <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
                  Aucun élève n’est sous {SEUIL_MOYENNE} de moyenne générale sur cette période.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-slate-100">
                  {aAccompagner.map((eleve) => {
                    const faible = eleve.matieres
                      .filter((m) => m.moyenne !== null)
                      .sort((a, b) => (a.moyenne as number) - (b.moyenne as number))[0];
                    return (
                      <li className="flex items-start justify-between gap-3 py-2.5" key={eleve.eleve_id}>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-slate-900">{nomComplet(eleve)}</p>
                          {faible ? (
                            <p className="text-xs text-slate-600">
                              Point faible : {nomMatiere.get(faible.matiere_id)} ({sur20(faible.moyenne)})
                            </p>
                          ) : null}
                        </div>
                        <p className="shrink-0 text-sm font-semibold tabular-nums text-red-800">{sur20(eleve.moyenne)}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
          <Classement donnees={donnees} rang={rang} />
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
  const { anomalies, notes_isolees: isolees, periodes } = donnees;
  const nomPeriode = (r: number) => periodes.find((p) => p.rang === r)?.nom ?? `Période ${r}`;
  if (donnees.matieres.length === 0) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
        {donnees.eleves.length === 0
          ? "Aucun élève dans la classe pour l’instant : les moyennes apparaîtront ici."
          : "Aucune moyenne possible : ajoutez les matières et leurs coefficients dans « Référentiel & Équipe »."}
      </p>
    );
  }
  return (
    <section aria-label="À compléter avant le bulletin" className="space-y-3">
      {anomalies.length > 0 ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />À compléter avant le bulletin (
            {anomalies.length})
          </h3>
          <p className="mt-1 text-sm">
            Ces matières n’ont pas encore de moyenne officielle. Sans elles, les moyennes générales et les rangs sont
            provisoires.
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {anomalies.map((a) => (
              <li key={`${a.rang}-${a.matiere_id}`}>
                <strong className="font-semibold">
                  {a.matiere}
                  {rang === null ? ` (${nomPeriode(a.rang)})` : ""}
                </strong>
                {" : "}
                {decrireAnomalie(a)}
              </li>
            ))}
          </ul>
          {onSaisir ? (
            <button
              className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800"
              onClick={onSaisir}
              type="button"
            >
              <PenLine aria-hidden="true" className="h-4 w-4" />
              Ouvrir les évaluations
            </button>
          ) : null}
        </div>
      ) : rang !== null && donnees.eleves.some((e) => e.etat === "complete") ? (
        <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4 shrink-0" />
          Toutes les matières sont complètes : les moyennes de cette période sont définitives.
        </p>
      ) : null}
      {isolees > 0 ? (
        <p className="text-sm text-slate-600">
          {isolees} note{isolees > 1 ? "s saisies" : " saisie"} avant les évaluations ne compte
          {isolees > 1 ? "nt" : ""} pas ici : on ne sait pas si c’était une interrogation, un devoir ou une composition.
        </p>
      ) : null}
    </section>
  );
}

function Classement({ donnees, rang }: { donnees: MoyennesClasse; rang: number | null }) {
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
        <h3 className="text-sm font-semibold text-slate-900" id={`${id}-titre`}>
          Classement : {matiere ? matiere.nom : "moyenne générale"}
        </h3>
        <div className="w-full sm:w-auto">
          <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={`${id}-matiere`}>
            Moyenne affichée
          </label>
          <select
            className={`${champ} w-full`}
            id={`${id}-matiere`}
            onChange={(event) => setMatiereId(event.target.value)}
            value={matiereId}
          >
            <option value="">Moyenne générale</option>
            {donnees.matieres.map((m) => (
              <option key={m.matiere_id} value={m.matiere_id}>
                {m.nom}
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
          <caption className="sr-only">Rang et moyenne de chaque élève</caption>
          <thead>
            <tr>
              <th scope="col">Élève</th>
              <th scope="col">Rang</th>
              {composantes ? (
                <>
                  <th scope="col">Interrogations</th>
                  <th scope="col">Devoirs</th>
                  <th scope="col">Composition</th>
                </>
              ) : null}
              <th scope="col">Moyenne</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {lignes.map(({ eleve, detail, resultat }) => (
              <tr key={eleve.eleve_id}>
                <th scope="row">{nomComplet(eleve)}</th>
                <td data-label="Rang">{afficherRang(resultat.rang, resultat.ex_aequo)}</td>
                {composantes ? (
                  <>
                    <td data-label="Interros">{afficherMoyenne(detail?.interrogations)}</td>
                    <td data-label="Devoirs">{detail?.devoirs.length ? detail.devoirs.map(afficherMoyenne).join(" · ") : "—"}</td>
                    <td data-label="Compo">{afficherMoyenne(detail?.composition)}</td>
                  </>
                ) : null}
                <td data-label="Moyenne">
                  <div>
                    {resultat.moyenne !== null ? (
                      <span className="font-semibold text-slate-900">{afficherMoyenne(resultat.moyenne)}</span>
                    ) : (
                      <span className="text-slate-600">{resultat.etat === "dispense" ? "Dispensé" : "Incomplète"}</span>
                    )}{" "}
                    {resultat.etat === "provisoire" ? (
                      <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
                        provisoire
                      </span>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
