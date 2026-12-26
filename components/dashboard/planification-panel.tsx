"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Check, Plus, Trash2 } from "lucide-react";

import { MesExamens } from "@/components/dashboard/mes-examens";
import { PlanningPropose } from "@/components/dashboard/planning-propose";
import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonAction, boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";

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
import { maintenant } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";
import { parLocale } from "@/lib/langue/formats";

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
  prevue: "bg-indigo-100 text-indigo-900",
  terminee: "bg-sauge text-sauge-fonce",
  annulee: "bg-slate-100 text-slate-700 ring-1 ring-slate-200",
};

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : t("Une erreur inattendue est survenue.");
}

function Champ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  );
}

const classeChamp =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const moisCourt = parLocale((locale) => new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }));

/** Petite page de calendrier : le jour se lit d'un coup d'œil. */
function DateTuile({ jour }: { jour: string }) {
  const t = useT();
  const date = new Date(`${jour}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <time
      className="w-12 shrink-0 overflow-hidden rounded-xl border-2 border-indigo-900 text-center leading-tight"
      dateTime={jour}
    >
      <span className="block bg-indigo-900 pb-0.5 text-xs font-semibold text-white">{moisCourt(t).format(date)}</span>
      <span className="block bg-white py-0.5 text-lg font-bold">{date.getUTCDate()}</span>
    </time>
  );
}

function Creneau({
  creneau,
  nom,
  envoi,
  onSupprimer,
}: {
  creneau: Disponibilite;
  nom: string;
  envoi: boolean;
  onSupprimer: (id: string) => Promise<void>;
}) {
  const t = useT();
  const debut = creneau.heure_debut.slice(0, 5);
  return (
    <div className="flex items-center justify-between gap-1 font-semibold tabular-nums">
      <span>
        {t("{0} à {1}", debut, creneau.heure_fin.slice(0, 5))}
      </span>
      <button
        aria-label={t("Supprimer le créneau {0} {1}", nom, debut)}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-700 hover:bg-indigo-50 hover:text-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 disabled:opacity-60"
        disabled={envoi}
        onClick={() => void onSupprimer(creneau.id)}
        type="button"
      >
        <Trash2 aria-hidden="true" className="h-4 w-4" />
      </button>
    </div>
  );
}

export function PlanificationPanel() {
  const t = useT();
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
  const [versionExamens, setVersionExamens] = useState(0);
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
      .catch((cause: unknown) => setErreur(messageErreur(t, cause)))
      .finally(() => setChargement(false));
  }, [chargerDonnees, t]);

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
        if (active) setErreur(messageErreur(t, cause));
      });
    return () => {
      active = false;
    };
  }, [planSelectionne, t]);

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
      setErreur(messageErreur(t, cause));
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
    }, t("Créneau ajouté."));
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
    }, t("Plan créé."));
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
    }, t("Séance ajoutée."));
  }

  async function changerStatut(seance: Seance, statut: StatutSeance) {
    await executer(async () => {
      await updateSeanceStatut(planSelectionne, seance.id, statut);
      setSeances(await getSeances(planSelectionne));
    }, t("Statut de la séance mis à jour."));
  }

  const afficherPlan = useCallback(
    async (planId: string) => {
      await chargerDonnees();
      setPlanSelectionne(planId);
      setSeances(await getSeances(planId));
    },
    [chargerDonnees],
  );

  async function supprimerDisponibilite(id: string) {
    await executer(async () => {
      await deleteDisponibilite(id);
      await chargerDonnees();
    }, t("Créneau supprimé."));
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
        <p role="status" className="text-sm font-medium text-slate-700">
          {t("Chargement de votre planification…")}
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
      <MesExamens onChange={() => setVersionExamens((v) => v + 1)} />
      <PlanningPropose
        onChange={afficherPlan}
        version={`${versionExamens} ${disponibilites.map((d) => d.id).join()}`}
      />
      {erreur ? (
        <p
          className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          role="alert"
        >
          {t(erreur)}</p>
      ) : null}
      {message ? (
        <p
          className="rounded-xl bg-sauge p-3.5 text-sm font-medium text-indigo-900"
          role="status"
        >
          {t(message)}</p>
      ) : null}

      {conflitsHoraires.length > 0 ? (
        <section
          role="alert"
          aria-labelledby="titre-conflits-horaires"
          className="rounded-2xl bg-sable p-5 text-amber-950"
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
                {t("Conflits détectés avec l’emploi du temps officiel")}
              </h2>
              <p className="text-sm leading-5 text-amber-900">
                {t("L’emploi du temps officiel de votre établissement reste prioritaire et non modifiable. Ajustez vos créneaux ou séances personnelles ci-dessous :")}
              </p>
              <ul className="list-disc space-y-1 pl-5 text-sm">
                {conflitsHoraires.map((conflit) => (
                  <li key={conflit.id}>
                    <strong>{conflit.sourceLabel}</strong>{" "}{t("chevauche")}{" "}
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
          className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div>
                <h2
                  id="titre-edt-officiel-eleve"
                  className="text-2xl font-bold"
                >
                  {t("Mes cours de la semaine")}
                </h2>
                <p className="text-sm text-slate-700">
                  {t("Rempli par votre école.")}
                </p>
              </div>
            </div>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {emploiDuTempsOfficiel.map((slot) => (
              <li
                key={slot.id}
                className="rounded-2xl bg-white p-4 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900">
                    {t(JOURS[slot.jour_semaine - 1] ?? t("Jour {0}", slot.jour_semaine))}, 
                    {slot.heure_debut.slice(0, 5)}–{slot.heure_fin.slice(0, 5)}</span>
                  {slot.salle ? (
                    <span className="rounded bg-white px-2 py-0.5 text-xs font-medium text-slate-700 ring-1 ring-slate-200">
                      {t("Salle {0}", slot.salle)}
                    </span>
                  ) : null}
                </div>
                <p className="mt-2 flex items-center gap-2 text-base font-bold">
                  <PastilleMatiere nom={slot.matiere_nom ?? t("Cours")} petite />
                  {slot.matiere_nom ? t(slot.matiere_nom) : t("Cours")}
                </p>
                <p className="mt-0.5 text-slate-700">
                  {slot.classe_nom}, {slot.etablissement_nom}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="titre-plans" className="space-y-4 rounded-3xl bg-indigo-50 p-5 sm:p-7">
        <h2 className="text-2xl font-bold" id="titre-plans">
          {t("Mes plans d’étude")}
        </h2>
        {plans.length > 0 ? (
          <div aria-label={t("Plan affiché")} className="flex flex-wrap gap-2" role="group">
            {plans.map((plan) => (
              <button
                aria-pressed={plan.id === planSelectionne}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-semibold transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-pressed:bg-indigo-900 aria-pressed:text-white"
                key={plan.id}
                onClick={() => setPlanSelectionne(plan.id)}
                type="button"
              >
                {plan.id === planSelectionne ? <Check aria-hidden="true" className="h-4 w-4" /> : null}
                {t(plan.titre)}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-slate-700">{t("Aucun plan pour le moment. Il se crée quand vous validez une semaine proposée, ou à la main ci-dessous.")}</p>
        )}

        {planSelectionne ? (
          <>
            <h3 className="sr-only">{t("Séances du plan")}</h3>
            {seances.length === 0 ? (
              <p className="text-slate-700">{t("Aucune séance prévue dans ce plan.")}</p>
            ) : (
              <>
                <label className="block font-semibold">
                  {t("{0} séance{1} terminée{2} sur {3}", seancesStats.terminees, seancesStats.terminees > 1 ? "s" : "", seancesStats.terminees > 1 ? "s" : "", seances.length)}
                  <progress className="mt-2 block w-full" max={seances.length} value={seancesStats.terminees} />
                </label>
                <ul className="grid gap-3 lg:grid-cols-2">
                  {seances.map((seance) => (
                    <li className="flex flex-wrap items-start gap-3 rounded-2xl bg-white p-4" key={seance.id}>
                      <DateTuile jour={seance.date_session} />
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="break-words font-bold">{t(seance.titre)}</p>
                        <p className="text-sm tabular-nums text-slate-700">
                          {t("{0} à {1}", seance.heure_debut.slice(0, 5), seance.heure_fin.slice(0, 5))}
                        </p>
                        {seance.statut === "prevue" && seance.date_session < maintenant().jour ? (
                          <p className="mt-1 w-fit rounded-lg bg-terre px-2 py-1 text-sm font-semibold text-indigo-900">
                            {t("Date passée, pas faite")}
                          </p>
                        ) : null}
                        {seance.objectif ? <p className="mt-1 whitespace-pre-line break-words text-sm text-slate-700">{t(seance.objectif)}</p> : null}
                      </div>
                      {seance.statut === "prevue" ? (
                        <div className="flex flex-wrap gap-2">
                          {seance.lien ? (
                            <Link aria-label={t("Commencer : {0}", t(seance.titre))} className={boutonAction} href={seance.lien}>
                              {t("Commencer")}
                              <ArrowRight aria-hidden="true" className="h-4 w-4" />
                            </Link>
                          ) : null}
                          <button
                            aria-label={t("Marquer terminée : {0}", t(seance.titre))}
                            className={boutonPrincipal}
                            disabled={envoi}
                            onClick={() => void changerStatut(seance, "terminee")}
                            type="button"
                          >
                            <Check aria-hidden="true" className="h-4 w-4" />
                            {t("Terminée")}
                          </button>
                          <button
                            aria-label={t("Annuler la séance : {0}", t(seance.titre))}
                            className={boutonNeutre}
                            disabled={envoi}
                            onClick={() => void changerStatut(seance, "annulee")}
                            type="button"
                          >
                            {t("Annuler")}
                          </button>
                        </div>
                      ) : (
                        <span className={`rounded-full px-3 py-1 text-sm font-semibold ${STYLES_STATUT[seance.statut]}`}>
                          {t(LIBELLES_STATUT[seance.statut])}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <details className="rounded-2xl bg-white p-4" open={seances.length === 0}>
          <summary className="min-h-6 cursor-pointer font-bold">{t("Nouvelle séance")}</summary>
          <form
                  className="mt-4 grid gap-4 sm:grid-cols-2"
                  onSubmit={soumettreSeance}
                >
                  <Champ label={t("Titre de la séance")}>
                    <input
                      className={classeChamp}
                      maxLength={120}
                      name="titre"
                      placeholder={t("ex. Annales Maths")}
                      required
                    />
                  </Champ>
                  <Champ label={t("Date")}>
                    <input
                      className={classeChamp}
                      name="date_session"
                      required
                      type="date"
                    />
                  </Champ>
                  <Champ label={t("De")}>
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
                      className={boutonPrincipal}
                      disabled={envoi || disponibilites.length === 0}
                      type="submit"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("Ajouter une séance")}
                    </button>
                    {disponibilites.length === 0 ? (
                      <p className="mt-2 text-sm text-slate-700">
                        {t("Ajoutez d’abord un créneau de disponibilité.")}
                      </p>
                    ) : null}
                  </div>
                </form>
        </details>
          </>
        ) : null}
        <details className="rounded-2xl bg-white p-4" >
          <summary className="min-h-6 cursor-pointer font-bold">{t("Nouveau plan")}</summary>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2"
            onSubmit={soumettrePlan}
          >
            <div className="sm:col-span-2">
              <Champ label={t("Titre du plan")}>
                <input
                  className={classeChamp}
                  maxLength={120}
                  name="titre"
                  placeholder={t("ex. Révisions Bac Blanc")}
                  required
                />
              </Champ>
            </div>
            <Champ label={t("Période")}>
              <select className={classeChamp} name="type_periode" required>
                {TYPES_PERIODE.map((type) => (
                  <option key={type.value} value={type.value}>
                    {t(type.label)}</option>
                ))}
              </select>
            </Champ>
            <Champ label={t("Date de début")}>
              <input
                className={classeChamp}
                name="date_debut"
                required
                type="date"
              />
            </Champ>
            <div className="sm:col-span-2">
              <Champ label={t("Date de fin (facultative)")}>
                <input className={classeChamp} name="date_fin" type="date" />
              </Champ>
            </div>
            <div className="sm:col-span-2">
              <Champ label={t("Objectifs ou contenu (facultatif)")}>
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
                className={boutonPrincipal}
                disabled={envoi}
                type="submit"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("Créer le plan")}
              </button>
            </div>
          </form>
        </details>
      </section>

      <section aria-labelledby="titre-disponibilites" className="space-y-4 rounded-3xl bg-sauge p-5 sm:p-7">
        <div>
          <h2 className="text-2xl font-bold" id="titre-disponibilites">
            {t("Quand je suis libre")}
          </h2>
          <p className="mt-1 text-slate-800">{t("Vos séances se placent dans ces créneaux.")}</p>
        </div>
        {disponibilites.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-4 xl:grid-cols-7">
            {creneauxParJour.hebdo.map(({ nom, items }) => (
              <li
                className={`flex items-start gap-3 rounded-2xl p-3 sm:block ${items.length ? "bg-white" : "hidden bg-white/40 sm:block"}`}
                key={nom}
              >
                <p className="w-24 py-2 font-bold sm:w-auto sm:py-0">{t(nom)}</p>
                <div className="flex-1 space-y-1.5 sm:mt-2">
                  {items.length === 0 ? (
                    <p className="text-sm text-slate-700">{t("Rien")}</p>
                  ) : (
                    items.map((creneau) => (
                      <Creneau creneau={creneau} envoi={envoi} key={creneau.id} nom={t(nom)} onSupprimer={supprimerDisponibilite} />
                    ))
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-slate-800">{t("Aucun créneau pour l’instant. Ajoutez-en un pour pouvoir placer vos séances.")}</p>
        )}
        {creneauxParJour.ponctuels.length > 0 ? (
          <ul aria-label={t("Dates précises")} className="flex flex-wrap gap-2">
            {creneauxParJour.ponctuels.map((creneau) => (
              <li className="flex items-center gap-3 rounded-2xl bg-white p-3" key={creneau.id}>
                <DateTuile jour={creneau.date_disponible ?? ""} />
                <Creneau creneau={creneau} envoi={envoi} nom={creneau.date_disponible ?? ""} onSupprimer={supprimerDisponibilite} />
              </li>
            ))}
          </ul>
        ) : null}
        <details className="rounded-2xl bg-white p-4" >
          <summary className="min-h-6 cursor-pointer font-bold">{t("Nouveau créneau")}</summary>
          <form
            className="mt-4 grid gap-4 sm:grid-cols-2"
            onSubmit={soumettreDisponibilite}
          >
            <Champ label={t("Répétition")}>
              <select
                className={classeChamp}
                value={typeDisponibilite}
                onChange={(event) =>
                  setTypeDisponibilite(
                    event.target.value as "hebdomadaire" | "ponctuelle",
                  )
                }
              >
                <option value="hebdomadaire">{t("Chaque semaine")}</option>
                <option value="ponctuelle">{t("Une date précise")}</option>
              </select>
            </Champ>
            {typeDisponibilite === "hebdomadaire" ? (
              <Champ label={t("Jour de la semaine")}>
                <select
                  className={classeChamp}
                  value={jour}
                  onChange={(event) => setJour(event.target.value)}
                >
                  {JOURS.map((nom, index) => (
                    <option key={nom} value={index + 1}>
                      {t(nom)}</option>
                  ))}
                </select>
              </Champ>
            ) : (
              <Champ label={t("Date")}>
                <input
                  className={classeChamp}
                  type="date"
                  required
                  value={dateDisponible}
                  onChange={(event) => setDateDisponible(event.target.value)}
                />
              </Champ>
            )}
            <Champ label={t("De")}>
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
                className={boutonPrincipal}
                disabled={envoi}
                type="submit"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t("Ajouter un créneau")}
              </button>
            </div>
          </form>
        </details>
      </section>
    </div>
  );
}
