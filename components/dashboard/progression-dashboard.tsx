"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRight,
  CalendarClock,
  Plus,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

import { boutonClair, boutonErreur, boutonNuit, boutonPrincipal } from "@/components/ui/boutons";
import { Cahiers } from "@/components/dashboard/cahiers";
import { Regle } from "@/components/dashboard/regle";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import {
  fetchMatieres,
  fetchNotes,
  fetchTrimestres,
  souscrireAuxMisesAJourNotes,
  type MatiereOption,
  type NoteDetail,
  type TrimestreOption,
} from "@/lib/api/notes";
import { fetchLiaisonsScolaires } from "@/lib/api/ecole";
import { getPlansEtude, getSeances, type Seance } from "@/lib/api/planification";
import { WhatIfSimulator } from "@/components/dashboard/what-if-simulator";
import { FormulaireSaisieNote } from "@/components/notes/FormulaireSaisieNote";
import { ChoixCalendrier } from "@/components/notes/choix-calendrier";
import {
  moyenneAnnee,
  moyennePonderee,
  moyennesParPeriode,
  notesDeLaPeriode,
  periodesOffice,
  type NoteCalculable,
} from "@/lib/notes/periodes";
import { maintenant } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";
import { parLocale } from "@/lib/langue/formats";

type DashboardData = {
  matieres: MatiereOption[];
  trimestres: TrimestreOption[];
  notes: NoteDetail[];
  liaisonActive: boolean;
  prochaineSeance: Seance | null;
};

const nombreFr = parLocale((locale) => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }));
const dateFr = parLocale((locale) => new Intl.DateTimeFormat(locale, {
  day: "2-digit",
  month: "short",
}));
const dateLongFr = parLocale((locale) => new Intl.DateTimeFormat(locale, {
  day: "2-digit",
  month: "short",
  year: "numeric",
}));

/**
 * La moyenne et tout ce qui en découle. `accueil` prend place à côté de la moyenne, `children` juste
 * dessous ; ils restent montés pendant que les notes se chargent.
 */
export function ProgressionDashboard({ accueil, children }: { accueil?: ReactNode; children?: ReactNode }) {
  const t = useT();
  const [data, setData] = useState<DashboardData | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [periodeChoisie, setTrimestreFiltre] = useState<string>("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  // Le dessin suit la largeur réelle : mêmes traits et mêmes chiffres sur téléphone et ordinateur.
  const [largeur, setLargeur] = useState(600);
  const mesurer = useCallback((element: SVGSVGElement | null) => {
    if (!element || typeof ResizeObserver === "undefined") return;
    const observateur = new ResizeObserver(([mesure]) => {
      if (mesure.contentRect.width > 0) setLargeur(Math.round(mesure.contentRect.width));
    });
    observateur.observe(element);
    return () => observateur.disconnect();
  }, []);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [objectif, setObjectif] = useState<number>(15);
  const [editingObjectif, setEditingObjectif] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("gradetrack:objectif");
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed >= 5 && parsed <= 20) {
          setObjectif(parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const chargerTout = useCallback(async () => {
    const [matieres, trimestres, notes, liaisons, plans] = await Promise.all([
      fetchMatieres(),
      fetchTrimestres(),
      fetchNotes(),
      fetchLiaisonsScolaires().catch(() => []),
      getPlansEtude().catch(() => []),
    ]);

    // Une séance passée n'est pas « prochaine » : seuls comptent les plans et les heures à venir.
    const { jour, heure } = maintenant();
    const enCours = plans.filter((p) => p.statut === "actif" && (!p.date_fin || p.date_fin >= jour)).slice(0, 4);
    const seances = await Promise.all(enCours.map((p) => getSeances(p.id).catch(() => [] as Seance[])));
    const quand = (s: Seance) => `${s.date_session}T${s.heure_fin.slice(0, 5)}`;
    const prochaineSeance =
      seances
        .flat()
        .filter((s) => s.statut === "prevue" && quand(s) > `${jour}T${heure}`)
        .sort((x, y) => quand(x).localeCompare(quand(y)))[0] ?? null;

    return {
      matieres,
      trimestres,
      notes,
      liaisonActive: liaisons.some((l) => l.statut === "actif"),
      prochaineSeance,
    };
  }, []);

  useEffect(() => {
    let actif = true;
    chargerTout()
      .then((res) => {
        if (actif) setData(res);
      })
      .catch((cause: unknown) => {
        if (actif) {
          setErreur(
            cause instanceof Error
              ? cause.message
              : t("Le chargement des notes a échoué."),
          );
        }
      });

    const unsub = souscrireAuxMisesAJourNotes(() => {
      void chargerTout()
        .then((res) => {
          if (actif) setData(res);
        })
        .catch(() => {});
    });

    return () => {
      actif = false;
      unsub();
    };
  }, [chargerTout, t]);

  const office = useMemo(() => periodesOffice(data?.trimestres ?? []), [data?.trimestres]);
  // Changer de découpage fait disparaître la période choisie : on revient à l'année.
  const trimestreFiltre = data?.trimestres.some((p) => p.id === periodeChoisie) ? periodeChoisie : "";

  const notesFiltrees = useMemo(() => {
    if (!data) return [];
    if (!trimestreFiltre) return data.notes;
    return notesDeLaPeriode(data.notes, trimestreFiltre, office);
  }, [data, office, trimestreFiltre]);

  const progression = useMemo(() => {
    return [...notesFiltrees].sort((a, b) =>
      a.dateEvaluation.localeCompare(b.dateEvaluation),
    );
  }, [notesFiltrees]);

  const matieresMap = useMemo(() => {
    const map = new Map<string, MatiereOption>();
    for (const m of data?.matieres ?? []) {
      map.set(m.id, m);
    }
    return map;
  }, [data?.matieres]);

  const matieresAvecNotes = useMemo(() => {
    if (!data) return [];
    return data.matieres
      .flatMap((matiere) => {
        const notes = notesFiltrees.filter(
          (note) => note.matiereId === matiere.id,
        );
        if (!notes.length) return [];
        const moyenne = moyennePonderee(notes);
        return [{ matiere, notes, moyenne }];
      })
      .sort((a, b) => (b.moyenne ?? 0) - (a.moyenne ?? 0));
  }, [data, notesFiltrees]);

  const calculerGenerale = useCallback(
    (notes: NoteCalculable[]) => (trimestreFiltre ? moyennePonderee(notes) : moyenneAnnee(notes, office)),
    [office, trimestreFiltre],
  );
  const moyenneGenerale = useMemo(() => calculerGenerale(notesFiltrees), [calculerGenerale, notesFiltrees]);

  const tendanceDelta = useMemo(() => {
    if (progression.length < 4) return null;
    const mid = Math.floor(progression.length / 2);
    const first = moyennePonderee(progression.slice(0, mid));
    const second = moyennePonderee(progression.slice(mid));
    if (first === null || second === null) return null;
    return second - first;
  }, [progression]);

  const derniereNote = progression.length
    ? progression[progression.length - 1]
    : null;

  function updateObjectif(val: number) {
    const clamped = Math.max(5, Math.min(20, val));
    setObjectif(clamped);
    try {
      window.localStorage.setItem("gradetrack:objectif", String(clamped));
    } catch {
      // ignore
    }
  }

  const page = (moyenne: ReactNode, suite?: ReactNode) => (
    <div className="space-y-4">
      <div className={`grid gap-4 ${accueil ? "lg:grid-cols-[3fr_2fr]" : ""}`}>
        {accueil}
        {moyenne}
      </div>
      {children}
      {suite ? <div className="space-y-14 pt-10">{suite}</div> : null}
      {quickAddOpen ? <QuickAddDrawer onClose={() => setQuickAddOpen(false)} /> : null}
    </div>
  );

  if (erreur) {
    return page(
      <section
        role="alert"
        className="rounded-3xl border border-red-200 bg-red-50 p-6"
      >
        <h2 className="font-semibold text-red-900">{t("Progression indisponible")}</h2>
        <p className="mt-2 text-sm text-red-800">{t(erreur)}</p>
        <Link
          className={`mt-4 ${boutonErreur}`}
          href="/dashboard/notes"
        >
          {t("Accéder à mes notes")}
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>,
    );
  }

  if (!data) {
    return page(
      <div className="min-h-72 rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <p role="status" className="font-medium">
          {t("Chargement de vos résultats…")}
        </p>
      </div>,
    );
  }

  if (data.notes.length === 0) {
    return page(
      <section className="flex flex-col rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
        <h2 className="text-2xl font-bold">{t("Commencez votre suivi")}</h2>
        <p className="mt-3 max-w-prose text-pretty text-indigo-50">
          {data.liaisonActive
            ? t("Vos moyennes s’afficheront ici dès que vos professeurs auront publié une note.")
            : t("Écrivez une première note : votre moyenne et vos matières se remplissent toutes seules.")}
        </p>
        {data.liaisonActive ? null : (
          <button type="button" onClick={() => setQuickAddOpen(true)} className={`mt-6 self-start ${boutonClair}`}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            {t("Saisir une note")}
          </button>
        )}
      </section>,
      <Cahiers lignes={[]} />,
    );
  }

  const calendrier = office[0]?.calendrier;
  const choisirPeriode = (id: string) => {
    setTrimestreFiltre(id);
    setHoveredIndex(null);
  };

  const hauteurDe = (valeur: number) => 256 - (Math.max(0, Math.min(20, valeur)) / 20) * 240;

  const chartPoints = progression.map((note, index) => {
    const x =
      progression.length === 1
        ? largeur / 2
        : 36 + (index * (largeur - 50)) / (progression.length - 1);
    const y = hauteurDe(note.valeur);
    return { x, y, note };
  });

  const polylinePoints = chartPoints.map((p) => `${p.x},${p.y}`).join(" ");
  const activePointIndex =
    hoveredIndex !== null && chartPoints[hoveredIndex]
      ? hoveredIndex
      : chartPoints.length > 0
        ? chartPoints.length - 1
        : null;
  const activePoint =
    activePointIndex !== null ? chartPoints[activePointIndex] : null;

  const avgY =
    moyenneGenerale !== null
      ? hauteurDe(moyenneGenerale)
      : null;

  return page(
    <section aria-labelledby="ma-moyenne" className="flex flex-col rounded-3xl bg-indigo-900 p-5 text-white sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="ma-moyenne" className="text-2xl font-bold">
          {t("Ma moyenne")}
        </h2>
        {calendrier ? <ChoixCalendrier actuel={calendrier} sombre /> : null}
        {data.trimestres.length > office.length || !calendrier ? (<>
        <label htmlFor="dashboard-trimestre" className="sr-only">
          {t("Période")}
        </label>
        <select
          id="dashboard-trimestre"
          value={trimestreFiltre}
          onChange={(e) => choisirPeriode(e.target.value)}
          className="min-h-11 max-w-full rounded-xl border border-indigo-400 bg-indigo-800 px-3 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
        >
          <option value="">{t("Toute l’année")}</option>
          {data.trimestres.map((trimestre) => (
            <option key={trimestre.id} value={trimestre.id}>
              {t(trimestre.nom)}
            </option>
          ))}
        </select>
        </>) : null}
      </div>

      {moyenneGenerale === null ? (
        <p className="mt-3 font-titre text-4xl font-bold">{t("Aucune note")}</p>
      ) : (
        <p className="mt-2 font-titre text-7xl font-bold tabular-nums tracking-tighter">
          {nombreFr(t).format(moyenneGenerale)}
          <span className="text-xl tracking-normal text-indigo-200"> / 20</span>
        </p>
      )}
      {tendanceDelta !== null && Math.abs(tendanceDelta) >= 0.01 ? (
        <p className={`mt-1 flex items-center gap-2 font-bold ${tendanceDelta > 0 ? "text-sauge-clair" : "text-sable"}`}>
          {tendanceDelta > 0 ? (
            <TrendingUp className="h-5 w-5 shrink-0" aria-hidden="true" />
          ) : (
            <TrendingDown className="h-5 w-5 shrink-0" aria-hidden="true" />
          )}
          {t("{0} de {1}", tendanceDelta > 0 ? t("En hausse") : t("En baisse"), nombreFr(t).format(Math.abs(tendanceDelta)))}
        </p>
      ) : null}

      {calendrier ? (
        <div className="mt-5">
          <div role="group" aria-label={t("Moyenne par période")} className={`grid gap-2 ${office.length === 2 ? "grid-cols-2" : "grid-cols-3"}`}>
            {moyennesParPeriode(data.notes, office).map(({ periode, moyenne }) => {
              const actif = periode.id === trimestreFiltre;
              return (
                <button
                  key={periode.id}
                  type="button"
                  aria-pressed={actif}
                  onClick={() => choisirPeriode(actif ? "" : periode.id)}
                  className={`min-h-11 rounded-2xl p-2.5 text-left leading-tight sm:p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${actif ? "bg-white text-indigo-900" : "bg-indigo-800 text-white hover:bg-indigo-700"}`}
                >
                  <span className="block text-sm font-medium">{t(periode.nom)}</span>
                  <span className="block font-titre text-2xl font-bold tabular-nums">
                    {moyenne === null ? <span className="block pt-1 font-sans text-sm font-medium leading-tight">{t("Aucune note")}</span> : nombreFr(t).format(moyenne)}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-sm text-indigo-100">
            {calendrier === "semestre"
              ? t("Année : (1er semestre + 2 × 2e semestre) / 3.")
              : t("Année : moyenne des trois trimestres.")}
          </p>
        </div>
      ) : null}

      <div className="mt-auto pt-6">
        <Regle moyenne={moyenneGenerale} objectif={objectif} />
        {editingObjectif ? (
          <label className="mt-3 block text-sm font-medium">
            {t("Définir mon objectif de moyenne")}
            <input
              type="range"
              min="8"
              max="20"
              step="0.5"
              value={objectif}
              onChange={(e) => updateObjectif(Number(e.target.value))}
              className="mt-1 h-11 w-full accent-sauge-clair"
            />
          </label>
        ) : null}
        <div className="mt-5 flex flex-wrap gap-2">
          {data.liaisonActive ? null : (
            <button type="button" onClick={() => setQuickAddOpen(true)} className={boutonClair}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Saisir une note")}
            </button>
          )}
          <button
            type="button"
            aria-expanded={editingObjectif}
            onClick={() => setEditingObjectif((v) => !v)}
            className={boutonNuit}
          >
            <Target className="h-4 w-4" aria-hidden="true" />
            {editingObjectif ? t("Garder cet objectif") : t("Changer l’objectif")}
          </button>
          <Link href="/dashboard/notes" className={boutonNuit}>
            {t("Toutes mes notes")}
          </Link>
        </div>
      </div>
    </section>,
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="flex items-center gap-4 rounded-3xl bg-indigo-50 p-5 sm:p-6">
          {derniereNote ? <PastilleMatiere nom={matieresMap.get(derniereNote.matiereId)?.nom ?? t("Matière")} /> : null}
          <div className="min-w-0 flex-1">
            <h2 className="font-sans text-base font-bold tracking-normal">{t("Dernière note")}</h2>
            <p className="break-words text-slate-700">
              {derniereNote
                ? t(matieresMap.get(derniereNote.matiereId)?.nom ?? "Matière")
                : t("Aucune sur cette période")}
            </p>
          </div>
          {derniereNote ? (
            <p className="font-titre text-3xl font-bold tabular-nums">
              {nombreFr(t).format(derniereNote.valeur)}
              <span className="font-sans text-base font-medium text-slate-700">/20</span>
            </p>
          ) : null}
        </section>
        <section className="flex flex-wrap items-center gap-4 rounded-3xl bg-terre p-5 sm:p-6">
          <div className="min-w-0 flex-1 basis-48">
            <h2 className="font-sans text-base font-bold tracking-normal">{t("Prochaine séance d’étude")}</h2>
            <p className="break-words text-slate-800">
              {data.prochaineSeance
                ? t("{0}, {1}, de {2} à {3}", t(data.prochaineSeance.titre), dateLongFr(t).format(new Date(`${data.prochaineSeance.date_session}T12:00:00`)), data.prochaineSeance.heure_debut.slice(0, 5), data.prochaineSeance.heure_fin.slice(0, 5))
                : t("Aucune de prévue")}
            </p>
          </div>
          <Link href="/dashboard/planification" className={boutonPrincipal}>
            <CalendarClock className="h-4 w-4" aria-hidden="true" />
            {data.prochaineSeance ? t("Voir mon planning") : t("Planifier une séance")}
          </Link>
        </section>
      </div>

      <Cahiers lignes={matieresAvecNotes} notes={data.notes} />

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7 xl:col-span-2">
          <h2 className="text-2xl font-bold">{t("Évolution de mes notes")}</h2>
          {progression.length < 2 ? (
              <p className="mt-6 rounded-xl bg-white p-4 text-sm text-slate-700">
                {t("Ajoutez une autre note pour afficher votre évolution.")}
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {activePoint ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <PastilleMatiere nom={matieresMap.get(activePoint.note.matiereId)?.nom ?? t("Matière")} petite />
                      <span className="font-semibold text-slate-900">
                        {t(matieresMap.get(activePoint.note.matiereId)?.nom ?? "Matière")}
                      </span>
                      <span className="text-slate-700">
                        {t("{0} (coef. {1})", t(activePoint.note.typeEvaluation), activePoint.note.coefficient)}
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate-700">
                        {dateLongFr(t).format(
                          new Date(`${activePoint.note.dateEvaluation}T12:00:00`),
                        )}
                      </span>
                      <span className="font-bold text-indigo-700">
                        {nombreFr(t).format(activePoint.note.valeur)} / 20
                      </span>
                    </div>
                  </div>
                ) : null}

                <svg
                  role="img"
                  aria-label={t("Évolution chronologique des notes sur 20")}
                  ref={mesurer}
                  viewBox={`0 0 ${largeur} 270`}
                  className="h-[270px] w-full overflow-visible text-[13px]"
                >
                  <title>{t("Évolution chronologique des notes sur 20")}</title>
                  {[0, 5, 10, 15, 20].map((valeur) => {
                    const y = hauteurDe(valeur);
                    return (
                      <g key={valeur}>
                        <line
                          x1="34"
                          x2={largeur - 6}
                          y1={y}
                          y2={y}
                          stroke={valeur === 10 ? "#7396bf" : "#c6d5e6"}
                          strokeDasharray={valeur === 10 ? "4 4" : undefined}
                          strokeWidth="1"
                        />
                        <text
                          x="26"
                          y={y + 5}
                          fill="#475569"
                          fontSize="1em"
                          textAnchor="end"
                        >
                          {valeur}
                        </text>
                      </g>
                    );
                  })}

                  {avgY !== null ? (
                    <line
                      x1="34"
                      x2={largeur - 6}
                      y1={avgY}
                      y2={avgY}
                      stroke="#1c5f56"
                      strokeDasharray="6 4"
                      strokeOpacity="0.8"
                      strokeWidth="1.5"
                    />
                  ) : null}

                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke="#12294b"
                    strokeWidth="2"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />

                  {chartPoints.map(({ x, y, note }, index) => {
                    const isSelected = activePointIndex === index;
                    return (
                      <g key={note.id} onMouseEnter={() => setHoveredIndex(index)} onClick={() => setHoveredIndex(index)}>
                        {/* Zone de toucher plus large que le point. */}
                        <circle cx={x} cy={y} r={14} fill="transparent" className="cursor-pointer" />
                        <circle
                          cx={x}
                          cy={y}
                          r={isSelected ? 6.5 : 4.5}
                          fill={isSelected ? "#12294b" : "#ffffff"}
                          stroke={isSelected ? "#ffffff" : "#12294b"}
                          strokeWidth="2.5"
                          className="cursor-pointer"
                          tabIndex={0}
                          onFocus={() => setHoveredIndex(index)}
                        >
                          <title>{t("{0} : {1} sur 20", dateFr(t).format(new Date(`${note.dateEvaluation}T12:00:00`)), nombreFr(t).format(note.valeur))}</title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>

                <p className="text-sm text-slate-700">
                  {t("Touchez un point pour voir la note. Le trait vert en pointillé est votre moyenne.")}
                </p>
              </div>
            )}
        </section>

        {/* What-If Simulator */}
        <WhatIfSimulator
          matieres={data.matieres}
          notes={notesFiltrees}
          moyenneActuelle={moyenneGenerale}
          calculerGenerale={calculerGenerale}
          trimestreId={trimestreFiltre || null}
        />
      </div>
    </>,
  );
}

function QuickAddDrawer({ onClose }: { onClose: () => void }) {
  const t = useT();
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={t("Saisie rapide d’une note")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-lg animate-slide-in-right flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              {t("Saisie rapide d’une note")}
            </h2>
            <p className="text-xs text-slate-500">
              {t("Le tableau de bord se met à jour automatiquement après l’ajout.")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Fermer la saisie rapide")}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <FormulaireSaisieNote />
        </div>
      </div>
    </div>
  );
}
