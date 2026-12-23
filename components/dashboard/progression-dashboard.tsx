"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CalendarClock,
  Plus,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";

import { boutonAction, boutonErreur, boutonNeutre, boutonPrincipal, petitAction } from "@/components/ui/boutons";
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
        return [{ matiere, notes, moyenne }];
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
          className={`mt-4 ${boutonErreur}`}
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
      <div className="space-y-10">
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Commencez votre suivi</h2>
          <p className="mt-2 max-w-prose text-slate-700">
            {data.liaisonActive
              ? "Vos moyennes s’afficheront ici dès que vos professeurs auront publié une note."
              : "Écrivez une première note : votre moyenne et vos cahiers se remplissent tout seuls."}
          </p>
          {data.liaisonActive ? null : (
            <button type="button" onClick={() => setQuickAddOpen(true)} className={`mt-4 ${boutonPrincipal}`}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Saisir une note
            </button>
          )}
        </section>
        <Cahiers lignes={[]} />
        {quickAddOpen ? <QuickAddDrawer onClose={() => setQuickAddOpen(false)} /> : null}
      </div>
    );
  }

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

  const faibleGenerale = moyenneGenerale !== null && moyenneGenerale < 10;

  return (
    <div className="space-y-10">
      <section aria-labelledby="ma-moyenne" className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="ma-moyenne" className="text-xl font-bold text-slate-900">
            Ma moyenne
          </h2>
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor="dashboard-trimestre" className="font-medium text-slate-700">
              Période
            </label>
            <select
              id="dashboard-trimestre"
              value={trimestreFiltre}
              onChange={(e) => {
                setTrimestreFiltre(e.target.value);
                setHoveredIndex(null);
              }}
              className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 font-medium text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            >
              <option value="">Toutes</option>
              {data.trimestres.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.nom}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <div>
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className={`text-4xl font-bold tabular-nums ${faibleGenerale ? "text-rose-700" : "text-slate-900"}`}>
                {moyenneGenerale === null ? "Aucune note" : `${nombreFr.format(moyenneGenerale)} / 20`}
              </span>
              {tendanceDelta !== null && Math.abs(tendanceDelta) >= 0.01 ? (
                <span
                  className={`inline-flex items-center gap-1.5 text-sm font-semibold ${
                    tendanceDelta > 0 ? "text-emerald-800" : "text-amber-800"
                  }`}
                >
                  {tendanceDelta > 0 ? (
                    <TrendingUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <TrendingDown className="h-4 w-4" aria-hidden="true" />
                  )}
                  {tendanceDelta > 0 ? "En hausse" : "En baisse"} de {nombreFr.format(Math.abs(tendanceDelta))} sur vos
                  dernières notes
                </span>
              ) : null}
            </p>
            <Regle moyenne={moyenneGenerale} objectif={objectif} />
            {editingObjectif ? (
              <label className="mt-3 block text-sm font-medium text-slate-700">
                Définir mon objectif de moyenne
                <input
                  type="range"
                  min="8"
                  max="20"
                  step="0.5"
                  value={objectif}
                  onChange={(e) => updateObjectif(Number(e.target.value))}
                  className="mt-1 h-11 w-full"
                />
              </label>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-2">
              {data.liaisonActive ? null : (
                <button type="button" onClick={() => setQuickAddOpen(true)} className={boutonPrincipal}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Saisir une note
                </button>
              )}
              <button
                type="button"
                aria-expanded={editingObjectif}
                onClick={() => setEditingObjectif((v) => !v)}
                className={boutonAction}
              >
                <Target className="h-4 w-4" aria-hidden="true" />
                {editingObjectif ? "Garder cet objectif" : "Changer l’objectif"}
              </button>
              <Link href="/dashboard/notes" className={boutonNeutre}>
                Toutes mes notes
              </Link>
            </div>
          </div>

          <dl className="grid content-start gap-5 text-sm sm:grid-cols-2 lg:grid-cols-1">
            <div>
              <dt className="text-slate-700">Dernière note</dt>
              <dd className="mt-1.5 flex items-center gap-3">
                {derniereNote ? (
                  <>
                    <PastilleMatiere nom={matieresMap.get(derniereNote.matiereId)?.nom ?? "Matière"} />
                    <span className="min-w-0">
                      <span className="block text-lg font-bold tabular-nums leading-tight text-slate-900">
                        {nombreFr.format(derniereNote.valeur)}/20
                      </span>
                      <span className="block break-words text-slate-700">
                        {matieresMap.get(derniereNote.matiereId)?.nom ?? "Matière"}
                      </span>
                    </span>
                  </>
                ) : (
                  "Aucune sur cette période"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-slate-700">Prochaine séance d’étude</dt>
              <dd className="mt-1.5">
                {data.prochaineSeance ? (
                  <>
                    <span className="block break-words font-bold text-slate-900">{data.prochaineSeance.titre}</span>
                    <span className="block text-slate-700">
                      {dateLongFr.format(new Date(`${data.prochaineSeance.date_session}T12:00:00`))}, de{" "}
                      {data.prochaineSeance.heure_debut.slice(0, 5)} à {data.prochaineSeance.heure_fin.slice(0, 5)}
                    </span>
                  </>
                ) : null}
                <Link href="/dashboard/planification" className={`${petitAction} ${data.prochaineSeance ? "mt-2" : ""}`}>
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                  {data.prochaineSeance ? "Voir mon planning" : "Planifier une séance"}
                </Link>
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <Cahiers lignes={matieresAvecNotes} notes={data.notes} />

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 xl:col-span-2">
          <h2 className="text-xl font-bold text-slate-900">Évolution de mes notes</h2>
          {progression.length < 2 ? (
              <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
                Ajoutez une autre note pour afficher votre évolution.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {activePoint ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-3.5 py-2.5 text-sm">
                    <div className="flex items-center gap-2">
                      <PastilleMatiere nom={matieresMap.get(activePoint.note.matiereId)?.nom ?? "Matière"} petite />
                      <span className="font-semibold text-slate-900">
                        {matieresMap.get(activePoint.note.matiereId)?.nom ??
                          "Matière"}
                      </span>
                      <span className="text-slate-700">
                        {activePoint.note.typeEvaluation} (coef.{" "}
                        {activePoint.note.coefficient})
                      </span>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-slate-700">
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
                  ref={mesurer}
                  viewBox={`0 0 ${largeur} 270`}
                  className="h-[270px] w-full overflow-visible text-[13px]"
                >
                  <title>Évolution chronologique des notes sur 20</title>
                  {[0, 5, 10, 15, 20].map((valeur) => {
                    const y = hauteurDe(valeur);
                    return (
                      <g key={valeur}>
                        <line
                          x1="34"
                          x2={largeur - 6}
                          y1={y}
                          y2={y}
                          stroke={valeur === 10 ? "#cbd5e1" : "#e2e8f0"}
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
                      stroke="#6366f1"
                      strokeDasharray="6 4"
                      strokeOpacity="0.55"
                      strokeWidth="1.5"
                    />
                  ) : null}

                  <polyline
                    points={polylinePoints}
                    fill="none"
                    stroke="#4338ca"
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
                          fill={isSelected ? "#4f46e5" : "#ffffff"}
                          stroke={isSelected ? "#ffffff" : "#4f46e5"}
                          strokeWidth="2.5"
                          className="cursor-pointer"
                          tabIndex={0}
                          onFocus={() => setHoveredIndex(index)}
                        >
                          <title>{`${dateFr.format(new Date(`${note.dateEvaluation}T12:00:00`))} : ${nombreFr.format(note.valeur)} sur 20`}</title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>

                <p className="text-sm text-slate-700">
                  Touchez un point pour voir la note. Le trait violet en pointillé est votre moyenne.
                </p>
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
