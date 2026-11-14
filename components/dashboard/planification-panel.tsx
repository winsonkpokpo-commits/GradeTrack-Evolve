"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useState,
} from "react";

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
    <label className="grid gap-1 text-sm font-medium text-slate-700">
      {label}
      {children}
    </label>
  );
}

const classeChamp =
  "min-h-11 rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700";

export function PlanificationPanel() {
  const [disponibilites, setDisponibilites] = useState<Disponibilite[]>([]);
  const [plans, setPlans] = useState<PlanEtude[]>([]);
  const [seances, setSeances] = useState<Seance[]>([]);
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
    const [creneaux, plansCharges] = await Promise.all([
      getDisponibilites(),
      getPlansEtude(),
    ]);
    setDisponibilites(creneaux);
    setPlans(plansCharges);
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

  if (chargement) {
    return <p role="status">Chargement de votre planification…</p>;
  }

  return (
    <div className="space-y-8">
      {erreur && (
        <p
          className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900"
          role="alert"
        >
          {erreur}
        </p>
      )}
      {message && (
        <p
          className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900"
          role="status"
        >
          {message}
        </p>
      )}

      <section aria-labelledby="titre-disponibilites" className="space-y-4">
        <div>
          <h2 id="titre-disponibilites" className="text-lg font-semibold">
            Mes disponibilités
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Les heures sont saisies selon votre heure locale.
          </p>
        </div>
        <form
          className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-2"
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
              className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
              disabled={envoi}
              type="submit"
            >
              Ajouter un créneau
            </button>
          </div>
        </form>

        {disponibilites.length === 0 ? (
          <p className="text-sm text-slate-600">
            Aucun créneau défini. Ajoutez-en pour pouvoir planifier vos séances.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
            {disponibilites.map((creneau) => (
              <li
                className="flex flex-wrap items-center justify-between gap-3 p-3"
                key={creneau.id}
              >
                <span>
                  {creneau.type_recurrence === "hebdomadaire"
                    ? `Chaque ${JOURS[(creneau.jour_semaine ?? 1) - 1]}`
                    : `Le ${creneau.date_disponible}`}
                  {` · ${creneau.heure_debut.slice(0, 5)}–${creneau.heure_fin.slice(0, 5)}`}
                </span>
                <button
                  className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
                  disabled={envoi}
                  onClick={() => void supprimerDisponibilite(creneau.id)}
                  type="button"
                >
                  Supprimer
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="titre-plans" className="space-y-4">
        <div>
          <h2 id="titre-plans" className="text-lg font-semibold">
            Mes plans d’étude
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Créez un plan et ajoutez-y vos séances manuellement.
          </p>
        </div>
        <form
          className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-2"
          onSubmit={soumettrePlan}
        >
          <Champ label="Titre du plan">
            <input
              className={classeChamp}
              maxLength={120}
              name="titre"
              required
            />
          </Champ>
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
          <Champ label="Date de fin (facultative)">
            <input className={classeChamp} name="date_fin" type="date" />
          </Champ>
          <Champ label="Objectifs ou contenu (facultatif)">
            <textarea
              className={`${classeChamp} min-h-24`}
              maxLength={5000}
              name="contenu"
              rows={3}
            />
          </Champ>
          <div className="flex items-end">
            <button
              className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
              disabled={envoi}
              type="submit"
            >
              Créer le plan
            </button>
          </div>
        </form>

        {plans.length > 0 && (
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
        )}
        {plans.length === 0 && (
          <p className="text-sm text-slate-600">
            Aucun plan pour le moment. Créez-en un pour organiser vos séances.
          </p>
        )}

        {planSelectionne && (
          <div className="space-y-4">
            <h3 className="font-semibold">Séances du plan</h3>
            <form
              className="grid gap-4 rounded-lg border border-slate-200 p-4 sm:grid-cols-2"
              onSubmit={soumettreSeance}
            >
              <Champ label="Titre de la séance">
                <input
                  className={classeChamp}
                  maxLength={120}
                  name="titre"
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
                  className="min-h-11 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
                  disabled={envoi || disponibilites.length === 0}
                  type="submit"
                >
                  Ajouter une séance
                </button>
                {disponibilites.length === 0 && (
                  <p className="mt-2 text-sm text-slate-600">
                    Ajoutez d’abord un créneau de disponibilité.
                  </p>
                )}
              </div>
            </form>

            {seances.length === 0 ? (
              <p className="text-sm text-slate-600">
                Aucune séance planifiée pour ce plan.
              </p>
            ) : (
              <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200">
                {seances.map((seance) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-3 p-3"
                    key={seance.id}
                  >
                    <span>
                      <strong>{seance.titre}</strong>
                      {` · ${seance.date_session} · ${seance.heure_debut.slice(0, 5)}–${seance.heure_fin.slice(0, 5)} · ${LIBELLES_STATUT[seance.statut]}`}
                    </span>
                    {seance.statut === "prevue" && (
                      <div className="flex gap-2">
                        <button
                          className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
                          disabled={envoi}
                          onClick={() =>
                            void changerStatut(seance, "terminee")
                          }
                          type="button"
                        >
                          Terminée
                        </button>
                        <button
                          className="min-h-11 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:opacity-60"
                          disabled={envoi}
                          onClick={() =>
                            void changerStatut(seance, "annulee")
                          }
                          type="button"
                        >
                          Annuler
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
