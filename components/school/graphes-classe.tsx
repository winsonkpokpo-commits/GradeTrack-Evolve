"use client";

import { useId, useMemo, useState } from "react";

import type { EleveClasse, MaquetteItem, NoteOfficielle } from "@/lib/api/ecole";
import { evolutionClasse, repartitionMoyennes, type PointEvolution } from "@/lib/classe/evolution";
import { nomEleve, SEUIL_MOYENNE } from "@/lib/classe/synthese";
import { parLocale } from "@/lib/langue/formats";
import type { Traducteur } from "@/lib/langue/traduire";
import { useT } from "@/lib/langue/contexte";

const nombre = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";

const sur20 = (t: Traducteur, valeur: number | null) => (valeur === null ? "—" : `${nombre(t).format(valeur)}/20`);

function nomMois(t: Traducteur, mois: string, court = false): string {
  return new Date(`${mois}-15T12:00:00`).toLocaleDateString(t.locale, {
    month: court ? "short" : "long",
    ...(court ? {} : { year: "numeric" }),
  });
}

const haut = (valeur: number) => `${100 - (valeur / 20) * 100}%`;

function Courbe({
  points,
  cle,
  couleur,
}: {
  points: PointEvolution[];
  cle: "classe" | "eleve";
  couleur: string;
}) {
  const x = (i: number) => ((i + 0.5) / points.length) * 100;
  const places = points.flatMap((p, i) => (p[cle] === null ? [] : [{ i, v: p[cle] as number }]));
  return (
    <>
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
      >
        <polyline
          fill="none"
          points={places.map(({ i, v }) => `${x(i)},${100 - (v / 20) * 100}`).join(" ")}
          stroke={couleur}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {places.map(({ i, v }) => (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
          key={i}
          style={{ left: `${x(i)}%`, top: haut(v), backgroundColor: couleur }}
        />
      ))}
    </>
  );
}

const ACCENT = "#1f4a7c";
const CONTEXTE = "#64748b";

/** Évolution mensuelle de la classe, d'une matière ou d'un élève, et répartition des moyennes. */
export function GraphesClasse({
  eleves,
  maquette,
  notes,
  syntheses,
}: {
  eleves: EleveClasse[];
  maquette: MaquetteItem[];
  /** Notes de la période choisie dans la vue d'ensemble. */
  notes: NoteOfficielle[];
  /** Moyennes générales officielles de la période. */
  syntheses: { moyenneGenerale: number | null }[];
}) {
  const t = useT();
  const id = useId();
  const [matiereId, setMatiereId] = useState("");
  const [eleveId, setEleveId] = useState("");
  const [actif, setActif] = useState<number | null>(null);

  const points = useMemo(
    () => evolutionClasse({ eleves, maquette, notes, matiereId, eleveId }),
    [eleves, maquette, notes, matiereId, eleveId],
  );
  const tranches = useMemo(() => repartitionMoyennes(syntheses), [syntheses]);
  const maximum = Math.max(1, ...tranches.map((tranche) => tranche.nombre));
  const moisNotes = points.filter((p) => p.classe !== null);
  const eleve = eleves.find((e) => e.eleve_id === eleveId);
  const nomChoisi = eleve ? nomEleve(eleve) : null;
  const matiere = maquette.find((m) => m.matiere_id === matiereId)?.matiere_nom;
  const point = actif === null ? undefined : points[actif];
  const premier = moisNotes[0];
  const dernier = moisNotes.at(-1);

  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <figure className={`${carte} min-w-0 lg:col-span-3`}>
        <figcaption>
          <h3 className="font-titre text-xl font-bold">
            {t("Évolution mois par mois : {0}", matiere ?? t("toutes les matières"))}
          </h3>
          <p className="mt-0.5 text-xs text-slate-600">
            {t("Tendance : moyenne sur 20 des notes de chaque mois. Ce n’est pas la moyenne officielle.{0}", premier && dernier && premier !== dernier
              ? t(" Classe : {0} en {1}, {2} en {3}.", sur20(t, premier.classe), nomMois(t, premier.mois), sur20(t, dernier.classe), nomMois(t, dernier.mois))
              : "")}
          </p>
        </figcaption>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-sm text-slate-700" htmlFor={`${id}-matiere`}>
              {t("Matière")}
            </label>
            <select
              className={champ}
              id={`${id}-matiere`}
              onChange={(e) => {
                setMatiereId(e.target.value);
                setActif(null);
              }}
              value={matiereId}
            >
              <option value="">{t("Toutes les matières")}</option>
              {maquette.map((m) => (
                <option key={m.matiere_id} value={m.matiere_id}>
                  {t(m.matiere_nom ?? "Matière")}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm text-slate-700" htmlFor={`${id}-eleve`}>
              {t("Comparer un élève à la classe")}
            </label>
            <select className={champ} id={`${id}-eleve`} onChange={(e) => setEleveId(e.target.value)} value={eleveId}>
              <option value="">{t("Aucun")}</option>
              {eleves.map((e) => (
                <option key={e.eleve_id} value={e.eleve_id}>
                  {nomEleve(e)}
                </option>
              ))}
            </select>
          </div>
        </div>

        {moisNotes.length < 2 ? (
          <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-700">
            {t("La courbe apparaît dès qu’il y a des notes sur deux mois différents.")}
          </p>
        ) : (
          <>
            <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
              {nomChoisi ? (
                <li className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="h-0.5 w-4 rounded" style={{ backgroundColor: ACCENT }} />
                  {nomChoisi}
                </li>
              ) : null}
              <li className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-0.5 w-4 rounded"
                  style={{ backgroundColor: nomChoisi ? CONTEXTE : ACCENT }}
                />
                {t("Classe")}
              </li>
              <li className="flex items-center gap-1.5">
                <span aria-hidden="true" className="w-4 border-t-[1.5px] border-dashed border-slate-500" />
                {t("Seuil de {0}", SEUIL_MOYENNE)}
              </li>
            </ul>
            <div className="mt-6 pl-7">
              <div className="relative h-52" onPointerLeave={() => setActif(null)}>
                {[0, 5, 10, 15, 20].map((v) => (
                  <div aria-hidden="true" className="absolute inset-x-0 border-t border-slate-200" key={v} style={{ top: haut(v) }}>
                    <span className="absolute -left-7 w-5 -translate-y-1/2 text-right text-xs tabular-nums text-slate-600">
                      {v}
                    </span>
                  </div>
                ))}
                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 border-t-[1.5px] border-dashed border-slate-500"
                  style={{ top: haut(SEUIL_MOYENNE) }}
                />
                <Courbe cle="classe" couleur={nomChoisi ? CONTEXTE : ACCENT} points={points} />
                {nomChoisi ? <Courbe cle="eleve" couleur={ACCENT} points={points} /> : null}
                <div className="absolute inset-0 flex">
                  {points.map((p, i) => (
                    <button
                      aria-label={t("{0} : classe {1}{2}", nomMois(t, p.mois), sur20(t, p.classe), nomChoisi ? `, ${nomChoisi} ${sur20(t, p.eleve)}` : "")}
                      className="relative h-full min-w-0 flex-1 focus-visible:outline-2 focus-visible:outline-indigo-600"
                      key={p.mois}
                      onBlur={() => setActif(null)}
                      onClick={() => setActif(i)}
                      onFocus={() => setActif(i)}
                      onPointerEnter={() => setActif(i)}
                      type="button"
                    >
                      {actif === i ? (
                        <span aria-hidden="true" className="absolute inset-y-0 left-1/2 border-l border-slate-400" />
                      ) : null}
                    </button>
                  ))}
                </div>
                {point && actif !== null ? (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute top-0 z-10 w-max max-w-48 rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-600 shadow-lg"
                    style={
                      actif < points.length / 2
                        ? { left: `calc(${((actif + 0.5) / points.length) * 100}% + 10px)` }
                        : { right: `calc(${100 - ((actif + 0.5) / points.length) * 100}% + 10px)` }
                    }
                  >
                    <p>{nomMois(t, point.mois)}</p>
                    {nomChoisi ? (
                      <p className="mt-1">
                        <strong className="text-sm text-slate-900">{sur20(t, point.eleve)}</strong> {nomChoisi}
                      </p>
                    ) : null}
                    <p className="mt-1">
                      <strong className="text-sm text-slate-900">{sur20(t, point.classe)}</strong>{" "}{t("Classe")}
                    </p>
                    <p className="mt-1">
                      {t("{0} note{1}", point.nbNotes, point.nbNotes > 1 ? "s" : "")}
                    </p>
                  </div>
                ) : null}
              </div>
              <div aria-hidden="true" className="mt-2 flex text-center text-xs text-slate-600">
                {points.map((p, i) => (
                  <span className="min-w-0 flex-1" key={p.mois}>
                    {points.length <= 8 || i % 2 === 0 ? nomMois(t, p.mois, true) : ""}
                  </span>
                ))}
              </div>
            </div>
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer py-2 font-semibold text-indigo-700">{t("Voir l’évolution en tableau")}</summary>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">{t("Moyenne sur 20 par mois")}</caption>
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-600">
                      <th className="py-2 pr-3 font-semibold" scope="col">{t("Mois")}</th>
                      <th className="py-2 pr-3 text-right font-semibold" scope="col">{t("Classe")}</th>
                      {nomChoisi ? <th className="py-2 pr-3 text-right font-semibold" scope="col">{nomChoisi}</th> : null}
                      <th className="py-2 text-right font-semibold" scope="col">{t("Notes")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {points.map((p) => (
                      <tr className="border-b border-slate-100 tabular-nums" key={p.mois}>
                        <th className="py-2 pr-3 font-medium text-slate-900" scope="row">{nomMois(t, p.mois)}</th>
                        <td className="py-2 pr-3 text-right">{sur20(t, p.classe)}</td>
                        {nomChoisi ? <td className="py-2 pr-3 text-right">{sur20(t, p.eleve)}</td> : null}
                        <td className="py-2 text-right">{p.nbNotes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </figure>

      <figure className={`${carte} min-w-0 lg:col-span-2`}>
        <figcaption>
          <h3 className="font-titre text-xl font-bold">{t("Répartition des élèves")}</h3>
          <p className="mt-0.5 text-xs text-slate-600">{t("Nombre d’élèves par tranche de moyenne générale.")}</p>
        </figcaption>
        <ul className="mt-4 space-y-2.5">
          {tranches.map((tranche) => (
            <li className="grid grid-cols-[6.5rem_1fr_2rem] items-center gap-2 text-sm" key={tranche.de}>
              <span className="text-slate-700">{tranche.a === 20 ? t("16 et plus") : tranche.de === 0 ? t("Moins de 5") : t("{0} à {1}", tranche.de, nombre(t).format(tranche.a - 0.01))}</span>
              <span aria-hidden="true" className="block h-4">
                {tranche.nombre > 0 ? (
                  <span
                    className="block h-full rounded-r bg-indigo-600"
                    style={{ width: `${(tranche.nombre / maximum) * 100}%` }}
                  />
                ) : null}
              </span>
              <span className="text-right font-semibold tabular-nums text-slate-900">{tranche.nombre}</span>
            </li>
          ))}
        </ul>
      </figure>
    </div>
  );
}
