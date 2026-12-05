"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  CalendarClock,
  ChevronRight,
  LineChart,
  Lock,
  Plus,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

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

type DashboardData = {
  matieres: MatiereOption[];
  trimestres: TrimestreOption[];
  notes: NoteDetail[];
  liaisonActive: boolean;
  prochaineSeance: Seance | null;
};

function moyennePonderee(notes: NoteDetail[]): number | null {
  const coefficientTotal = notes.reduce(
    (total, note) => total + note.coefficient,
    0,
  );
  if (coefficientTotal <= 0) return null;
  return (
    notes.reduce((total, note) => total + note.valeur * note.coefficient, 0) /
    coefficientTotal
  );
}

function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX} ${p0.y}, ${midX} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

const nombreFr = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 });
const dateFr = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
});
const dateLongFr = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function ProgressionDashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [trimestreFiltre, setTrimestreFiltre] = useState<string>("");
  const [chartMode, setChartMode] = useState<"courbe" | "barres">("courbe");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const [selectedMatiereId, setSelectedMatiereId] = useState<string | null>(null);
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

    let prochaineSeance: Seance | null = null;
    const planActif = plans.find((p) => p.statut === "actif") ?? plans[0];
    if (planActif) {
      const seances = await getSeances(planActif.id).catch(() => [] as Seance[]);
      const prevues = seances
        .filter((s) => s.statut === "prevue")
        .sort((a, b) =>
          `${a.date_session}T${a.heure_debut}`.localeCompare(
            `${b.date_session}T${b.heure_debut}`,
          ),
        );
      prochaineSeance = prevues[0] ?? null;
    }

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
              : "Le chargement des notes a échoué.",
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
  }, [chargerTout]);

  const notesFiltrees = useMemo(() => {
    if (!data) return [];
    if (!trimestreFiltre) return data.notes;
    return data.notes.filter((n) => n.trimestreId === trimestreFiltre);
  }, [data, trimestreFiltre]);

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
        const min = Math.min(...notes.map((n) => n.valeur));
        const max = Math.max(...notes.map((n) => n.valeur));
        return [{ matiere, notes, moyenne, min, max }];
      })
      .sort((a, b) => (b.moyenne ?? 0) - (a.moyenne ?? 0));
  }, [data, notesFiltrees]);

  const moyenneGenerale = useMemo(
    () => moyennePonderee(notesFiltrees),
    [notesFiltrees],
  );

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

  const selectedMatiereData = useMemo(() => {
    if (!selectedMatiereId) return null;
    return (
      matieresAvecNotes.find((item) => item.matiere.id === selectedMatiereId) ??
      null
    );
  }, [matieresAvecNotes, selectedMatiereId]);

  function updateObjectif(val: number) {
    const clamped = Math.max(5, Math.min(20, val));
    setObjectif(clamped);
    try {
      window.localStorage.setItem("gradetrack:objectif", String(clamped));
    } catch {
      // ignore
    }
  }

  if (erreur) {
    return (
      <section
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 p-6"
      >
        <h2 className="font-semibold text-red-900">Progression indisponible</h2>
        <p className="mt-2 text-sm text-red-800">{erreur}</p>
        <Link
          className="mt-4 inline-flex items-center gap-1.5 font-semibold text-red-900 underline"
          href="/dashboard/notes"
        >
          Accéder à mes notes
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>
    );
  }

  if (!data) {
    return (
      <div className="space-y-6">
        <p role="status" className="text-sm font-medium text-slate-500">
          Chargement de vos résultats…
        </p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (data.notes.length === 0) {
    return (
      <>
        <section className="relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-slate-950 p-8 text-white shadow-soft">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-indigo-600/30 blur-3xl"
          />
          <div className="relative z-10 max-w-2xl space-y-4">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-500/20 px-3 py-1 text-xs font-semibold text-cyan-300 ring-1 ring-indigo-400/30">
              Tableau de bord prêt
            </span>
            <h2 className="text-2xl font-bold tracking-tight">
              Commencez votre suivi
            </h2>
            <p className="text-sm leading-6 text-slate-300">
              Vos moyennes pondérées, graphiques d’évolution et simulations
              d’impact apparaîtront ici dès l’ajout de vos premières notes.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              {!data.liaisonActive ? (
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Saisir une note maintenant
                </button>
              ) : null}
              <Link
                href="/dashboard/notes"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:bg-slate-800"
              >
                Ouvrir Mes notes
              </Link>
            </div>
          </div>
        </section>
        {quickAddOpen ? (
          <QuickAddDrawer onClose={() => setQuickAddOpen(false)} />
        ) : null}
      </>
    );
  }

  const chartPoints = progression.map((note, index) => {
    const x =
      progression.length === 1
        ? 300
        : 36 + (index * 536) / (progression.length - 1);
    const y = 186 - (Math.max(0, Math.min(20, note.valeur)) / 20) * 160;
    return { x, y, note };
  });

  const polylinePoints = chartPoints.map((p) => `${p.x},${p.y}`).join(" ");
  const smoothPath = buildSmoothPath(chartPoints);
  const areaPath =
    chartPoints.length > 0
      ? `${smoothPath} L ${chartPoints[chartPoints.length - 1].x} 186 L ${chartPoints[0].x} 186 Z`
      : "";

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
      ? 186 - (Math.max(0, Math.min(20, moyenneGenerale)) / 20) * 160
      : null;

  const progressObjectifPct =
    moyenneGenerale !== null
      ? Math.min(100, Math.round((moyenneGenerale / objectif) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Control Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white px-4 py-3 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <label
            htmlFor="dashboard-trimestre"
            className="text-xs font-semibold uppercase tracking-wider text-slate-500"
          >
            Période
          </label>
          <select
            id="dashboard-trimestre"
            value={trimestreFiltre}
            onChange={(e) => {
              setTrimestreFiltre(e.target.value);
              setHoveredIndex(null);
            }}
            className="min-h-9 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-800 focus:border-indigo-600 focus:bg-white focus:outline-none"
          >
            <option value="">Toutes les périodes</option>
            {data.trimestres.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nom}
              </option>
            ))}
          </select>

          {data.liaisonActive ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-3 py-1 text-xs font-medium text-cyan-800 ring-1 ring-cyan-200">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Mode scolaire actif
            </span>
          ) : null}
        </div>

        <div className="flex items-center gap-2">
          {!data.liaisonActive ? (
            <button
              type="button"
              onClick={() => setQuickAddOpen(true)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-95"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Saisie rapide
            </button>
          ) : null}
          <Link
            href="/dashboard/notes"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            Voir toutes les notes
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <section
        aria-label="Résumé des résultats"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Moyenne générale + Objectif */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Moyenne générale pondérée
            </p>
            {tendanceDelta !== null ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums ${
                  tendanceDelta >= 0
                    ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                    : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                }`}
              >
                {tendanceDelta >= 0 ? (
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                ) : (
                  <TrendingDown className="h-3 w-3" aria-hidden="true" />
                )}
                {tendanceDelta >= 0 ? "+" : ""}
                {nombreFr.format(tendanceDelta)}
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-indigo-700">
            {moyenneGenerale === null
              ? "—"
              : `${nombreFr.format(moyenneGenerale)} / 20`}
          </p>
          <div className="mt-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <button
                type="button"
                onClick={() => setEditingObjectif((v) => !v)}
                className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-indigo-600"
              >
                <Target className="h-3 w-3" aria-hidden="true" />
                Objectif : {nombreFr.format(objectif)}/20
              </button>
              <span className="font-semibold tabular-nums text-slate-700">
                {progressObjectifPct}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-cyan-500 transition-all duration-300"
                style={{ width: `${progressObjectifPct}%` }}
              />
            </div>
            {editingObjectif ? (
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="range"
                  min="8"
                  max="20"
                  step="0.5"
                  aria-label="Définir mon objectif de moyenne"
                  value={objectif}
                  onChange={(e) => updateObjectif(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            ) : null}
          </div>
        </article>

        {/* KPI 2: Matières suivies */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Matières suivies
            </p>
            <BookOpen className="h-4 w-4 text-indigo-500" aria-hidden="true" />
          </div>
          <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
            {matieresAvecNotes.length}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            {notesFiltrees.length} résultat{notesFiltrees.length > 1 ? "s" : ""}{" "}
            enregistré{notesFiltrees.length > 1 ? "s" : ""}
            {matieresAvecNotes[0]
              ? ` · Top : ${matieresAvecNotes[0].matiere.nom}`
              : ""}
          </p>
        </article>

        {/* KPI 3: Dernière évaluation */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Dernière évaluation
            </p>
            <Award className="h-4 w-4 text-cyan-600" aria-hidden="true" />
          </div>
          {derniereNote ? (
            <>
              <p className="mt-2 text-3xl font-bold tabular-nums text-slate-900">
                {nombreFr.format(derniereNote.valeur)} / 20
              </p>
              <p className="mt-2 truncate text-xs text-slate-500">
                <span className="font-semibold text-slate-700">
                  {matieresMap.get(derniereNote.matiereId)?.nom ?? "Matière"}
                </span>{" "}
                · {derniereNote.typeEvaluation} (coef. {derniereNote.coefficient})
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-500">Aucune sur cette période</p>
          )}
        </article>

        {/* KPI 4: Prochaine séance d'étude */}
        <article className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Prochaine séance
            </p>
            <CalendarClock
              className="h-4 w-4 text-violet-600"
              aria-hidden="true"
            />
          </div>
          {data.prochaineSeance ? (
            <>
              <p className="mt-2 truncate text-lg font-bold text-slate-900">
                {data.prochaineSeance.titre}
              </p>
              <p className="mt-1 text-xs tabular-nums text-slate-500">
                {dateLongFr.format(
                  new Date(`${data.prochaineSeance.date_session}T12:00:00`),
                )}{" "}
                · {data.prochaineSeance.heure_debut.slice(0, 5)} –{" "}
                {data.prochaineSeance.heure_fin.slice(0, 5)}
              </p>
              <Link
                href="/dashboard/planification"
                className="mt-2.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Ouvrir mon agenda
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm font-medium text-slate-700">
                Aucune séance planifiée
              </p>
              <Link
                href="/dashboard/planification"
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Planifier une révision
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </>
          )}
        </article>
      </section>

      {/* Main Analytics + Simulator Grid */}
      <div className="grid gap-6 xl:grid-cols-3">
        {/* Interactive Chart */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6 xl:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Évolution des notes
              </h2>
              <p className="text-xs text-slate-500">
                Survolez ou sélectionnez un point pour inspecter l’évaluation
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => setChartMode("courbe")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  chartMode === "courbe"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <LineChart className="h-3.5 w-3.5" aria-hidden="true" />
                Courbe
              </button>
              <button
                type="button"
                onClick={() => setChartMode("barres")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  chartMode === "barres"
                    ? "bg-white text-indigo-700 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
                Comparatif matières
              </button>
            </div>
          </div>

          {chartMode === "courbe" ? (
            progression.length < 2 ? (
              <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                Ajoutez une autre note pour afficher votre évolution.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {activePoint ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 px-3.5 py-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                      <span className="font-semibold text-slate-900">
                        {matieresMap.get(activePoint.note.matiereId)?.nom ??
                          "Matière"}
                      </span>
                      <span className="text-slate-500">
                        · {activePoint.note.typeEvaluation} (coef.{" "}
                        {activePoint.note.coefficient})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate-500">
                        {dateLongFr.format(
                          new Date(`${activePoint.note.dateEvaluation}T12:00:00`),
                        )}
                      </span>
                      <span className="font-bold text-indigo-700">
                        {nombreFr.format(activePoint.note.valeur)} / 20
                      </span>
                    </div>
                  </div>
                ) : null}

                <svg
                  role="img"
                  aria-label="Évolution chronologique des notes sur 20"
                  viewBox="0 0 600 210"
                  className="h-60 w-full overflow-visible"
                >
                  <title>Évolution chronologique des notes sur 20</title>
                  <defs>
                    <linearGradient id="gt-area-grad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="gt-line-grad" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#4f46e5" />
                      <stop offset="100%" stopColor="#06b6d4" />
                    </linearGradient>
                  </defs>

                  {[0, 5, 10, 15, 20].map((valeur) => {
                    const y = 186 - (valeur / 20) * 160;
                    return (
                      <g key={valeur}>
                        <line
                          x1="34"
                          x2="584"
                          y1={y}
                          y2={y}
                          stroke={valeur === 10 ? "#cbd5e1" : "#e2e8f0"}
                          strokeDasharray={valeur === 10 ? "4 4" : undefined}
                          strokeWidth="1"
                        />
                        <text
                          x="6"
                          y={y + 4}
                          fill="#64748b"
                          fontSize="12"
                        >
                          {valeur}
                        </text>
                      </g>
                    );
                  })}

                  {avgY !== null ? (
                    <line
                      x1="34"
                      x2="584"
                      y1={avgY}
                      y2={avgY}
                      stroke="#6366f1"
                      strokeDasharray="6 4"
                      strokeOpacity="0.55"
                      strokeWidth="1.5"
                    />
                  ) : null}

                  <path d={areaPath} fill="url(#gt-area-grad)" />
                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke="url(#gt-line-grad)"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    opacity="0.25"
                  />
                  <path
                    d={smoothPath}
                    fill="none"
                    stroke="url(#gt-line-grad)"
                    strokeWidth="3"
                    strokeLinecap="round"
                  />

                  {chartPoints.map(({ x, y, note }, index) => {
                    const isSelected = activePointIndex === index;
                    return (
                      <g key={note.id}>
                        <circle
                          cx={x}
                          cy={y}
                          r={isSelected ? 6.5 : 4.5}
                          fill={isSelected ? "#4f46e5" : "#ffffff"}
                          stroke={isSelected ? "#ffffff" : "#4f46e5"}
                          strokeWidth="2.5"
                          className="cursor-pointer transition-all"
                          tabIndex={0}
                          onMouseEnter={() => setHoveredIndex(index)}
                          onFocus={() => setHoveredIndex(index)}
                          onClick={() => setHoveredIndex(index)}
                        >
                          <title>{`${dateFr.format(new Date(`${note.dateEvaluation}T12:00:00`))} : ${nombreFr.format(note.valeur)} sur 20`}</title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>

                <p className="text-xs text-slate-500">
                  Trait pointillé indigo : moyenne générale actuelle · Ligne
                  centrale : seuil 10/20.
                </p>
              </div>
            )
          ) : (
            <div className="mt-5 space-y-3">
              {matieresAvecNotes.map(({ matiere, notes, moyenne }) => {
                const pct =
                  moyenne !== null
                    ? Math.max(0, Math.min(100, (moyenne / 20) * 100))
                    : 0;
                const barColor =
                  (moyenne ?? 0) >= 14
                    ? "bg-emerald-500"
                    : (moyenne ?? 0) >= 10
                      ? "bg-indigo-600"
                      : "bg-amber-500";
                return (
                  <button
                    key={matiere.id}
                    type="button"
                    onClick={() => setSelectedMatiereId(matiere.id)}
                    className="block w-full rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-left transition hover:border-indigo-200 hover:bg-indigo-50/40"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {matiere.nom}
                      </span>
                      <span className="font-bold tabular-nums text-slate-900">
                        {moyenne === null
                          ? "—"
                          : `${nombreFr.format(moyenne)} / 20`}{" "}
                        <span className="font-normal text-slate-500">
                          ({notes.length})
                        </span>
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                      <div
                        className={`h-full rounded-full transition-all ${barColor}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* What-If Simulator */}
        <WhatIfSimulator
          matieres={data.matieres}
          notes={notesFiltrees}
          moyenneActuelle={moyenneGenerale}
        />
      </div>

      {/* Subject Cards Grid with Drill-down */}
      <section>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Moyennes par matière
            </h2>
            <p className="text-xs text-slate-500">
              Cliquez sur une matière pour consulter le détail de ses notes.
            </p>
          </div>
          <Link
            href="/dashboard/notes"
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
          >
            Voir et saisir mes notes
          </Link>
        </div>

        <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {matieresAvecNotes.map(({ matiere, notes, moyenne, min, max }) => {
            const pct =
              moyenne !== null
                ? Math.max(0, Math.min(100, (moyenne / 20) * 100))
                : 0;
            const accent =
              (moyenne ?? 0) >= 14
                ? "text-emerald-700"
                : (moyenne ?? 0) >= 10
                  ? "text-indigo-700"
                  : "text-amber-700";
            const barColor =
              (moyenne ?? 0) >= 14
                ? "bg-emerald-500"
                : (moyenne ?? 0) >= 10
                  ? "bg-indigo-600"
                  : "bg-amber-500";
            return (
              <li key={matiere.id}>
                <button
                  type="button"
                  onClick={() => setSelectedMatiereId(matiere.id)}
                  className="group w-full rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-card transition hover:-translate-y-0.5 hover:border-indigo-300 hover:shadow-soft"
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-slate-900 group-hover:text-indigo-700">
                      {matiere.nom}
                    </h3>
                    <span className={`font-bold tabular-nums ${accent}`}>
                      {moyenne === null ? "—" : `${nombreFr.format(moyenne)} / 20`}
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <span>
                      {notes.length} note{notes.length > 1 ? "s" : ""}
                    </span>
                    <span>
                      Min {nombreFr.format(min)} · Max {nombreFr.format(max)}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Subject Drill-Down Drawer */}
      {selectedMatiereData ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label={`Détail ${selectedMatiereData.matiere.nom}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedMatiereId(null);
          }}
        >
          <div className="flex h-full w-full max-w-md animate-slide-in-right flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedMatiereData.matiere.nom}
                </h2>
                <p className="text-xs text-slate-500">
                  Moyenne pondérée :{" "}
                  <span className="font-semibold text-indigo-700">
                    {selectedMatiereData.moyenne === null
                      ? "—"
                      : `${nombreFr.format(selectedMatiereData.moyenne)} / 20`}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMatiereId(null)}
                aria-label="Fermer le détail de la matière"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-6">
              {[...selectedMatiereData.notes]
                .sort((a, b) => b.dateEvaluation.localeCompare(a.dateEvaluation))
                .map((note) => (
                  <div
                    key={note.id}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {note.typeEvaluation}
                      </span>
                      <span className="text-base font-bold tabular-nums text-indigo-700">
                        {nombreFr.format(note.valeur)} / 20
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                      <span>
                        {dateLongFr.format(
                          new Date(`${note.dateEvaluation}T12:00:00`),
                        )}
                      </span>
                      <span className="tabular-nums">
                        Coef. {note.coefficient}
                      </span>
                    </div>
                    {note.commentaire ? (
                      <p className="mt-2 border-t border-slate-200/80 pt-2 text-xs text-slate-600">
                        {note.commentaire}
                      </p>
                    ) : null}
                  </div>
                ))}
            </div>

            <div className="border-t border-slate-200 p-4">
              <Link
                href="/dashboard/notes"
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800"
              >
                Gérer dans Mes notes
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      ) : null}

      {/* Quick Add Note Slide-Over Drawer */}
      {quickAddOpen ? (
        <QuickAddDrawer onClose={() => setQuickAddOpen(false)} />
      ) : null}
    </div>
  );
}

function QuickAddDrawer({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Saisie rapide d’une note"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-full w-full max-w-lg animate-slide-in-right flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Saisie rapide d’une note
            </h2>
            <p className="text-xs text-slate-500">
              Le tableau de bord se met à jour automatiquement après l’ajout.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la saisie rapide"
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
