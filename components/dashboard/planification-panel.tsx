"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  GraduationCap,
  Layers,
  Lock,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";

import {
  fetchEmploiDuTempsScolaireEleve,
  type EmploiDuTempsEleveCreneau,
} from "@/lib/api/ecole";
import { detecterConflitsHoraires } from "@/lib/planification/conflits";
import {
  createDisponibilite,
  createPlanEtude,
  createSeance,
  deleteDisponibilite,
  Disponibilite,
  getDisponibilites,
  getPlansEtude,
  getSeances,
  PlanEtude,
  Seance,
  StatutSeance,
  TypePeriode,
  updateSeanceStatut,
} from "@/lib/api/planification";

const JOURS = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
];

const TYPES_PERIODE: { value: TypePeriode; label: string }[] = [
  { value: "journalier", label: "Journalier" },
  { value: "hebdomadaire", label: "Hebdomadaire" },
  { value: "mensuel", label: "Mensuel" },
  { value: "semestriel", label: "Semestriel" },
  { value: "personnalise", label: "Personnalisé" },
];

const LIBELLES_STATUT: Record<StatutSeance, string> = {
  prevue: "Prévue",
  terminee: "Terminée",
  annulee: "Annulée",
};

const STYLES_STATUT: Record<StatutSeance, string> = {
  prevue: "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200",
  terminee: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  annulee: "bg-slate-100 text-slate-600 ring-1 ring-slate-200",
};

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : "Une erreur inattendue est survenue.";
}

function Champ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-xs font-semibold text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  );
}

const classeChamp =
  "min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

export function PlanificationPanel() {
  const [disponibilites, setDisponibilites] = useState<Disponibilite[]>([]);
  const [plans, setPlans] = useState<PlanEtude[]>([]);
  const [seances, setSeances] = useState<Seance[]>([]);
  const [emploiDuTempsOfficiel, setEmploiDuTempsOfficiel] = useState<
    EmploiDuTempsEleveCreneau[]
  >([]);
  const [planSelectionne, setPlanSelectionne] = useState("");
  const [typeDisponibilite, setTypeDisponibilite] = useState<
    "hebdomadaire" | "ponctuelle"
  >("hebdomadaire");
  const [jour, setJour] = useState("1");
  const [dateDisponible, setDateDisponible] = useState("");
  const [heureDebut, setHeureDebut] = useState("");
  const [heureFin, setHeureFin] = useState("");
  const [chargement, setChargement] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const chargerDonnees = useCallback(async () => {
    setErreur(null);
    const [creneaux, plansCharges, edtOfficiel] = await Promise.all([
      getDisponibilites(),
      getPlansEtude(),
      fetchEmploiDuTempsScolaireEleve().catch(
        () => [] as EmploiDuTempsEleveCreneau[],
      ),
    ]);
    setDisponibilites(creneaux);
    setPlans(plansCharges);
    setEmploiDuTempsOfficiel(edtOfficiel);
    setPlanSelectionne((selection) =>
      plansCharges.some((plan) => plan.id === selection)
        ? selection
        : (plansCharges[0]?.id ?? ""),
    );
  }, []);

  useEffect(() => {
    void chargerDonnees()
      .catch((cause: unknown) => setErreur(messageErreur(cause)))
      .finally(() => setChargement(false));
  }, [chargerDonnees]);

  useEffect(() => {
    if (!planSelectionne) {
      setSeances([]);
      return;
    }
    let active = true;
    setErreur(null);
    getSeances(planSelectionne)
      .then((lignes) => {
        if (active) setSeances(lignes);
      })
      .catch((cause: unknown) => {
        if (active) setErreur(messageErreur(cause));
      });
    return () => {
      active = false;
    };
  }, [planSelectionne]);

  async function executer(
    action: () => Promise<void>,
    confirmation: string,
  ): Promise<void> {
    setErreur(null);
    setMessage(null);
    setEnvoi(true);
    try {
      await action();
      setMessage(confirmation);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function soumettreDisponibilite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const donnees =
      typeDisponibilite === "hebdomadaire"
        ? {
            type_recurrence: "hebdomadaire" as const,
            jour_semaine: Number(jour),
            heure_debut: heureDebut,
            heure_fin: heureFin,
          }
        : {
            type_recurrence: "ponctuelle" as const,
            date_disponible: dateDisponible,
            heure_debut: heureDebut,
            heure_fin: heureFin,
          };
    await executer(async () => {
      await createDisponibilite(donnees);
      setHeureDebut("");
      setHeureFin("");
      setDateDisponible("");
      await chargerDonnees();
    }, "Créneau ajouté.");
  }

  async function soumettrePlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const donnees = new FormData(form);
    await executer(async () => {
      const plan = await createPlanEtude({
        titre: String(donnees.get("titre") ?? ""),
        type_periode: String(donnees.get("type_periode")) as TypePeriode,
        date_debut: String(donnees.get("date_debut") ?? ""),
        ...(donnees.get("date_fin")
          ? { date_fin: String(donnees.get("date_fin")) }
          : {}),
        ...(donnees.get("contenu")
          ? { contenu: String(donnees.get("contenu")) }
          : {}),
      });
      form.reset();
      await chargerDonnees();
      setPlanSelectionne(plan.id);
    }, "Plan créé.");
  }

  async function soumettreSeance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!planSelectionne) return;
    const form = event.currentTarget;
    const donnees = new FormData(form);
    await executer(async () => {
      await createSeance(planSelectionne, {
        titre: String(donnees.get("titre") ?? ""),
        date_session: String(donnees.get("date_session") ?? ""),
        heure_debut: String(donnees.get("heure_debut") ?? ""),
        heure_fin: String(donnees.get("heure_fin") ?? ""),
      });
      form.reset();
      setSeances(await getSeances(planSelectionne));
    }, "Séance ajoutée.");
  }

  async function changerStatut(seance: Seance, statut: StatutSeance) {
    await executer(async () => {
      await updateSeanceStatut(planSelectionne, seance.id, statut);
      setSeances(await getSeances(planSelectionne));
    }, "Statut de la séance mis à jour.");
  }

  async function supprimerDisponibilite(id: string) {
    await executer(async () => {
      await deleteDisponibilite(id);
      await chargerDonnees();
    }, "Créneau supprimé.");
  }

  const seancesStats = useMemo(() => {
    const terminees = seances.filter((s) => s.statut === "terminee").length;
    const prevues = seances.filter((s) => s.statut === "prevue").length;
    const pct =
      seances.length > 0 ? Math.round((terminees / seances.length) * 100) : 0;
    return { terminees, prevues, pct };
  }, [seances]);

  const creneauxParJour = useMemo(() => {
    const hebdo = JOURS.map((nom, index) => ({
      nom,
      jourIndex: index + 1,
      items: disponibilites.filter(
        (d) => d.type_recurrence === "hebdomadaire" && d.jour_semaine === index + 1,
      ),
    }));
    const ponctuels = disponibilites.filter(
      (d) => d.type_recurrence === "ponctuelle",
    );
    return { hebdo, ponctuels };
  }, [disponibilites]);

  const conflitsHoraires = useMemo(
    () =>
      detecterConflitsHoraires(
        emploiDuTempsOfficiel,
        disponibilites,
        seances,
      ),
    [disponibilites, emploiDuTempsOfficiel, seances],
  );

  if (chargement) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm font-medium text-slate-500">
          Chargement de votre planification…
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white"
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {erreur ? (
        <p
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          role="alert"
        >
          {erreur}
        </p>
      ) : null}
      {message ? (
        <p
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm font-medium text-emerald-800"
          role="status"
        >
          {message}
        </p>
      ) : null}

      {conflitsHoraires.length > 0 ? (
        <section
          role="alert"
          aria-labelledby="titre-conflits-horaires"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h2
                id="titre-conflits-horaires"
                className="text-sm font-bold text-amber-950"
              >
                Conflits détectés avec l’emploi du temps officiel
              </h2>
              <p className="text-xs leading-5 text-amber-900">
                L’emploi du temps officiel de votre établissement reste
                prioritaire et non modifiable. Ajustez vos créneaux ou séances
                personnelles ci-dessous :
              </p>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                {conflitsHoraires.map((conflit) => (
                  <li key={conflit.id}>
                    <strong>{conflit.sourceLabel}</strong> chevauche{" "}
                    <strong>{conflit.officielLabel}</strong> ({conflit.etablissementNom})
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      ) : null}

      {emploiDuTempsOfficiel.length > 0 ? (
        <section
          aria-labelledby="titre-edt-officiel-eleve"
          className="rounded-2xl border border-cyan-200/80 bg-white p-5 shadow-card sm:p-6"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/80">
                <GraduationCap className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <h2
                  id="titre-edt-officiel-eleve"
                  className="text-base font-semibold text-slate-900"
                >
                  Emploi du temps officiel de vos établissements
                </h2>
                <p className="text-xs text-slate-500">
                  Prioritaire et verrouillé (lecture seule).
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Lecture seule
            </span>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {emploiDuTempsOfficiel.map((slot) => (
              <li
                key={slot.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {JOURS[slot.jour_semaine - 1] ?? `Jour ${slot.jour_semaine}`} ·{" "}
                    {slot.heure_debut.slice(0, 5)}–{slot.heure_fin.slice(0, 5)}
                  </span>
                  {slot.salle ? (
                    <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium text-slate-600 ring-1 ring-slate-200">
                      Salle {slot.salle}
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 font-semibold text-indigo-700">
                  {slot.matiere_nom ?? "Cours"}
                </p>
                <p className="mt-0.5 text-slate-500">
                  {slot.etablissement_nom} — {slot.classe_nom}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Summary KPI Bar */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Créneaux libres</span>
            <Clock className="h-4 w-4 text-cyan-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {disponibilites.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Disponibilités hebdo & ponctuelles
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Plans d’étude</span>
            <Layers className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {plans.length}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Programmes configurés
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-slate-950 p-4 text-white shadow-card">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>Avancement du plan</span>
            <span className="tabular-nums text-cyan-300">
              {seancesStats.pct}%
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {seancesStats.terminees} / {seances.length}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all"
              style={{ width: `${seancesStats.pct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Section 1: Disponibilités + Grille hebdo */}
      <section
        aria-labelledby="titre-disponibilites"
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-50 text-cyan-700 ring-1 ring-cyan-200/80">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="titre-disponibilites"
                className="text-base font-semibold text-slate-900"
              >
                Mes disponibilités
              </h2>
              <p className="text-xs text-slate-500">
                Les heures sont saisies selon votre heure locale.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          <form
            className="grid gap-3.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2 lg:col-span-5"
            onSubmit={soumettreDisponibilite}
          >
            <Champ label="Répétition">
              <select
                className={classeChamp}
                value={typeDisponibilite}
                onChange={(event) =>
                  setTypeDisponibilite(
                    event.target.value as "hebdomadaire" | "ponctuelle",
                  )
                }
              >
                <option value="hebdomadaire">Chaque semaine</option>
                <option value="ponctuelle">Une date précise</option>
              </select>
            </Champ>
            {typeDisponibilite === "hebdomadaire" ? (
              <Champ label="Jour de la semaine">
                <select
                  className={classeChamp}
                  value={jour}
                  onChange={(event) => setJour(event.target.value)}
                >
                  {JOURS.map((nom, index) => (
                    <option key={nom} value={index + 1}>
                      {nom}
                    </option>
                  ))}
                </select>
              </Champ>
            ) : (
              <Champ label="Date">
                <input
                  className={classeChamp}
                  type="date"
                  required
                  value={dateDisponible}
                  onChange={(event) => setDateDisponible(event.target.value)}
                />
              </Champ>
            )}
            <Champ label="De">
              <input
                className={classeChamp}
                type="time"
                required
                value={heureDebut}
                onChange={(event) => setHeureDebut(event.target.value)}
              />
            </Champ>
            <Champ label="À">
              <input
                className={classeChamp}
                type="time"
                required
                value={heureFin}
                onChange={(event) => setHeureFin(event.target.value)}
              />
            </Champ>
            <div className="sm:col-span-2">
              <button
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                disabled={envoi}
                type="submit"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Ajouter un créneau
              </button>
            </div>
          </form>

          {/* Grille Hebdomadaire */}
          <div className="space-y-4 lg:col-span-7">
            {disponibilites.length === 0 ? (
              <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
                <p className="text-sm text-slate-500">
                  Aucun créneau défini. Ajoutez-en pour pouvoir planifier vos
                  séances.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-7">
                  {creneauxParJour.hebdo.map(({ nom, items }) => (
                    <div
                      key={nom}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-2.5"
                    >
                      <p className="text-xs font-semibold text-slate-700">
                        {nom.slice(0, 3)}.
                      </p>
                      <div className="mt-2 space-y-1.5">
                        {items.length === 0 ? (
                          <p className="text-[11px] text-slate-400">—</p>
                        ) : (
                          items.map((creneau) => (
                            <div
                              key={creneau.id}
                              className="group flex items-center justify-between gap-1 rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-semibold tabular-nums text-indigo-800 ring-1 ring-indigo-200/70"
                            >
                              <span>
                                {creneau.heure_debut.slice(0, 5)}–
                                {creneau.heure_fin.slice(0, 5)}
                              </span>
                              <button
                                type="button"
                                aria-label={`Supprimer le créneau ${nom} ${creneau.heure_debut.slice(0, 5)}`}
                                disabled={envoi}
                                onClick={() =>
                                  void supprimerDisponibilite(creneau.id)
                                }
                                className="rounded p-0.5 text-indigo-500 hover:bg-indigo-100 hover:text-red-700"
                              >
                                <Trash2 className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Liste complète accessible avec bouton "Supprimer" explicite */}
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {disponibilites.map((creneau) => (
                    <li
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                      key={creneau.id}
                    >
                      <span className="font-medium text-slate-800">
                        {creneau.type_recurrence === "hebdomadaire"
                          ? `Chaque ${JOURS[(creneau.jour_semaine ?? 1) - 1]}`
                          : `Le ${creneau.date_disponible}`}
                        <span className="ml-2 font-normal tabular-nums text-slate-500">
                          {creneau.heure_debut.slice(0, 5)}–
                          {creneau.heure_fin.slice(0, 5)}
                        </span>
                      </span>
                      <button
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 disabled:opacity-60"
                        disabled={envoi}
                        onClick={() => void supprimerDisponibilite(creneau.id)}
                        type="button"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Supprimer
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Section 2: Plans d'étude & Séances */}
      <section
        aria-labelledby="titre-plans"
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
      >
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200/80">
              <Calendar className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2
                id="titre-plans"
                className="text-base font-semibold text-slate-900"
              >
                Mes plans d’étude
              </h2>
              <p className="text-xs text-slate-500">
                Créez un plan et ajoutez-y vos séances manuellement.
              </p>
            </div>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Création de plan */}
          <form
            className="grid gap-3.5 self-start rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-2 lg:col-span-5"
            onSubmit={soumettrePlan}
          >
            <div className="sm:col-span-2">
              <Champ label="Titre du plan">
                <input
                  className={classeChamp}
                  maxLength={120}
                  name="titre"
                  placeholder="ex. Révisions Bac Blanc"
                  required
                />
              </Champ>
            </div>
            <Champ label="Période">
              <select className={classeChamp} name="type_periode" required>
                {TYPES_PERIODE.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </Champ>
            <Champ label="Date de début">
              <input
                className={classeChamp}
                name="date_debut"
                required
                type="date"
              />
            </Champ>
            <div className="sm:col-span-2">
              <Champ label="Date de fin (facultative)">
                <input className={classeChamp} name="date_fin" type="date" />
              </Champ>
            </div>
            <div className="sm:col-span-2">
              <Champ label="Objectifs ou contenu (facultatif)">
                <textarea
                  className={`${classeChamp} min-h-20`}
                  maxLength={5000}
                  name="contenu"
                  rows={2}
                />
              </Champ>
            </div>
            <div className="sm:col-span-2">
              <button
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:opacity-95 disabled:opacity-60"
                disabled={envoi}
                type="submit"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Créer le plan
              </button>
            </div>
          </form>

          {/* Plans existants + Séances */}
          <div className="space-y-5 lg:col-span-7">
            {plans.length > 0 ? (
              <div className="space-y-3">
                <Champ label="Plan sélectionné">
                  <select
                    className={classeChamp}
                    value={planSelectionne}
                    onChange={(event) => setPlanSelectionne(event.target.value)}
                  >
                    {plans.map((plan) => (
                      <option key={plan.id} value={plan.id}>
                        {plan.titre} · {plan.date_debut}
                      </option>
                    ))}
                  </select>
                </Champ>

                <div className="flex flex-wrap gap-2">
                  {plans.map((plan) => {
                    const actif = plan.id === planSelectionne;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setPlanSelectionne(plan.id)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          actif
                            ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                            : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                        }`}
                      >
                        {plan.titre}
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-5 text-center text-sm text-slate-500">
                Aucun plan pour le moment. Créez-en un pour organiser vos
                séances.
              </p>
            )}

            {planSelectionne ? (
              <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/50 p-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Séances du plan
                </h3>
                <form
                  className="grid gap-3 sm:grid-cols-2"
                  onSubmit={soumettreSeance}
                >
                  <Champ label="Titre de la séance">
                    <input
                      className={classeChamp}
                      maxLength={120}
                      name="titre"
                      placeholder="ex. Annales Maths"
                      required
                    />
                  </Champ>
                  <Champ label="Date">
                    <input
                      className={classeChamp}
                      name="date_session"
                      required
                      type="date"
                    />
                  </Champ>
                  <Champ label="De">
                    <input
                      className={classeChamp}
                      name="heure_debut"
                      required
                      type="time"
                    />
                  </Champ>
                  <Champ label="À">
                    <input
                      className={classeChamp}
                      name="heure_fin"
                      required
                      type="time"
                    />
                  </Champ>
                  <div className="sm:col-span-2">
                    <button
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
                      disabled={envoi || disponibilites.length === 0}
                      type="submit"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Ajouter une séance
                    </button>
                    {disponibilites.length === 0 ? (
                      <p className="mt-2 text-xs text-slate-500">
                        Ajoutez d’abord un créneau de disponibilité.
                      </p>
                    ) : null}
                  </div>
                </form>

                {seances.length === 0 ? (
                  <p className="text-sm text-slate-500">
                    Aucune séance planifiée pour ce plan.
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {seances.map((seance) => (
                      <li
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
                        key={seance.id}
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-sm font-semibold text-slate-900">
                              {seance.titre}
                            </strong>
                            <span
                              className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                                STYLES_STATUT[seance.statut]
                              }`}
                            >
                              {LIBELLES_STATUT[seance.statut]}
                            </span>
                          </div>
                          <p className="text-xs tabular-nums text-slate-500">
                            {seance.date_session} ·{" "}
                            {seance.heure_debut.slice(0, 5)}–
                            {seance.heure_fin.slice(0, 5)}
                          </p>
                        </div>

                        {seance.statut === "prevue" ? (
                          <div className="flex gap-2">
                            <button
                              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-60"
                              disabled={envoi}
                              onClick={() =>
                                void changerStatut(seance, "terminee")
                              }
                              type="button"
                            >
                              <CheckCircle2
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Terminée
                            </button>
                            <button
                              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 disabled:opacity-60"
                              disabled={envoi}
                              onClick={() =>
                                void changerStatut(seance, "annulee")
                              }
                              type="button"
                            >
                              <XCircle
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Annuler
                            </button>
                          </div>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </section>
    </div>
  );
}
