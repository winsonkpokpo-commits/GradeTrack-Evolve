"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarRange } from "lucide-react";

import {
  fetchAnnees,
  fetchElevesPassage,
  modifierPeriodes,
  ouvrirAnnee,
  passerAnnee,
  type AnneeScolaire,
  type ElevePassage,
  type Periode,
} from "@/lib/api/annee-scolaire";
import type { ClasseScolaireGeree, EtablissementAdmin } from "@/lib/api/ecole";
import { anneeDe, anneeSuivante, destinationProposee, periodesParDefaut } from "@/lib/ecole/annee";

const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const bouton = "min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
const principal = `${bouton} bg-indigo-600 text-white hover:bg-indigo-700`;
const secondaire = `${bouton} border border-slate-300 text-slate-800 hover:bg-slate-50`;

type Vue = "resume" | "ouvrir" | "dates" | "passage";
type Recapitulatif = {
  periodes: Periode[];
  destinations: { inscription_id: string; classe_id: string | null }[];
};

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

function dateLisible(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function pluriel(nombre: number, mot: string): string {
  return `${nombre} ${mot}${nombre > 1 ? "s" : ""}`;
}

function nomEleve(eleve: ElevePassage): string {
  return [eleve.prenom, eleve.nom].filter(Boolean).join(" ") || eleve.email;
}

function lirePeriodes(form: FormData, modele: Periode[]): Periode[] {
  return modele.map((p, i) => ({
    nom: p.nom,
    date_debut: String(form.get(`debut-${i}`) ?? ""),
    date_fin: String(form.get(`fin-${i}`) ?? ""),
  }));
}

function ChampsPeriodes({ prefixe, periodes }: { prefixe: string; periodes: Periode[] }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {periodes.map((p, i) => (
        <fieldset key={p.nom} className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-900">{p.nom}</legend>
          <div className="space-y-2">
            {(["debut", "fin"] as const).map((borne) => (
              <div key={borne}>
                <label htmlFor={`${prefixe}-${borne}-${i}`} className="mb-1 block text-sm text-slate-700">
                  {borne === "debut" ? "Début" : "Fin"}
                </label>
                <input
                  id={`${prefixe}-${borne}-${i}`}
                  name={`${borne}-${i}`}
                  type="date"
                  required
                  defaultValue={borne === "debut" ? p.date_debut : p.date_fin}
                  className={champ}
                />
              </div>
            ))}
          </div>
        </fieldset>
      ))}
    </div>
  );
}

/** Année en cours d'un établissement : ouverture, dates et passage à la suivante. */
export function AnneeScolairePanel({
  etablissement,
  classes,
  onChange,
}: {
  etablissement: EtablissementAdmin;
  classes: ClasseScolaireGeree[];
  onChange: () => void;
}) {
  const [annees, setAnnees] = useState<AnneeScolaire[] | null>(null);
  const [vue, setVue] = useState<Vue>("resume");
  const [eleves, setEleves] = useState<ElevePassage[]>([]);
  const [recap, setRecap] = useState<Recapitulatif | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const titre = useRef<HTMLHeadingElement>(null);
  const titreRecap = useRef<HTMLHeadingElement>(null);
  const id = `annee-${etablissement.id}`;
  const calendrier = etablissement.calendrier ?? "trimestre";

  useEffect(() => {
    let actif = true;
    fetchAnnees(etablissement.id)
      .then((liste) => {
        if (actif) setAnnees(liste);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(cause));
      });
    return () => {
      actif = false;
    };
  }, [etablissement.id]);

  useEffect(() => {
    if (recap) titreRecap.current?.focus();
  }, [recap]);

  async function executer(action: () => Promise<string>) {
    setEnvoi(true);
    setErreur(null);
    setAnnonce("");
    try {
      setAnnonce(await action());
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function terminer(message: string): Promise<string> {
    setAnnees(await fetchAnnees(etablissement.id));
    fermer();
    onChange();
    return message;
  }

  function fermer() {
    setVue("resume");
    setRecap(null);
    setErreur(null);
    titre.current?.focus();
  }

  if (!annees) {
    return erreur ? (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        {erreur}
      </p>
    ) : null;
  }

  const enCours = annees.find((a) => a.statut === "en_cours");
  const closes = annees.filter((a) => a.statut === "close");
  const libelleOuverture = anneeDe(new Date());
  const prochaine = enCours ? anneeSuivante(enCours.libelle) : libelleOuverture;
  const modeleProchain = periodesParDefaut(prochaine, calendrier);
  const finAnnee = enCours?.periodes.at(-1)?.date_fin;
  const anneePasFinie = finAnnee ? new Date(`${finAnnee}T23:59:59`) > new Date() : false;
  const classesEnCours = classes.filter(
    (c) => c.etablissement_id === etablissement.id && !c.annee_close,
  );

  function ouvrir(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const periodes = lirePeriodes(new FormData(event.currentTarget), modeleProchain);
    void executer(async () => {
      const { classes_rattachees: n } = await ouvrirAnnee(etablissement.id, {
        libelle: libelleOuverture,
        periodes,
      });
      return terminer(
        `Année ${libelleOuverture} ouverte. ${pluriel(n, "classe")} rattachée${n > 1 ? "s" : ""}.`,
      );
    });
  }

  function enregistrerDates(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enCours) return;
    const periodes = lirePeriodes(new FormData(event.currentTarget), enCours.periodes);
    void executer(async () => {
      await modifierPeriodes(etablissement.id, enCours.id, periodes);
      return terminer("Dates enregistrées pour toutes les classes de l’année.");
    });
  }

  function preparerPassage() {
    void executer(async () => {
      setEleves(await fetchElevesPassage(etablissement.id));
      setVue("passage");
      return "";
    });
  }

  function verifierPassage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setErreur(null);
    setRecap({
      periodes: lirePeriodes(form, modeleProchain),
      destinations: eleves.map((eleve) => {
        const choix = form.get(`eleve-${eleve.inscription_id}`) || form.get(`classe-${eleve.classe_id}`);
        return {
          inscription_id: eleve.inscription_id,
          classe_id: !choix || choix === "aucune" ? null : String(choix),
        };
      }),
    });
  }

  function confirmerPassage() {
    if (!recap || !enCours) return;
    void executer(async () => {
      const r = await passerAnnee(etablissement.id, { libelle: prochaine, ...recap });
      return terminer(
        `Année ${prochaine} ouverte : ${pluriel(r.classes_reconduites, "classe")}, ` +
          `${pluriel(r.eleves_inscrits, "élève")} en classe, ${r.eleves_sans_classe} sans classe.`,
      );
    });
  }

  const optionsClasses = classesEnCours.map((c) => (
    <option key={c.id} value={c.id}>
      {c.nom}
    </option>
  ));

  return (
    <section
      aria-labelledby={id}
      className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
            <CalendarRange aria-hidden="true" className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h2 ref={titre} id={id} tabIndex={-1} className="font-semibold text-slate-900">
              {enCours ? `Année scolaire ${enCours.libelle}` : "Année scolaire"}
            </h2>
            <p className="text-sm text-slate-600">
              {etablissement.nom}
              {enCours ? `, ${pluriel(enCours.nombre_classes, "classe")}` : ""}
            </p>
            {enCours && vue === "resume" ? (
              <ul className="mt-2 space-y-1 text-sm text-slate-700">
                {enCours.periodes.map((p) => (
                  <li key={p.nom}>
                    <strong className="font-semibold">{p.nom}</strong> : du {dateLisible(p.date_debut)} au{" "}
                    {dateLisible(p.date_fin)}
                  </li>
                ))}
              </ul>
            ) : null}
            {!enCours && vue === "resume" ? (
              <p className="mt-2 text-sm text-slate-700">
                Ouvrez l’année une fois : vos classes, présentes et futures, reçoivent automatiquement leurs{" "}
                {calendrier === "semestre" ? "semestres" : "trimestres"}.
              </p>
            ) : null}
          </div>
        </div>
        {vue === "resume" ? (
          <div className="flex flex-wrap gap-2">
            {enCours ? (
              <>
                <button type="button" className={secondaire} onClick={() => setVue("dates")}>
                  Modifier les dates
                </button>
                <button type="button" className={secondaire} disabled={envoi} onClick={preparerPassage}>
                  Préparer {prochaine}
                </button>
              </>
            ) : (
              <button type="button" className={principal} onClick={() => setVue("ouvrir")}>
                Ouvrir l’année {libelleOuverture}
              </button>
            )}
          </div>
        ) : null}
      </div>

      <p role="status" className={annonce ? "text-sm font-medium text-emerald-800" : "sr-only"}>
        {annonce}
      </p>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {erreur}
        </p>
      ) : null}

      {vue === "ouvrir" || (vue === "dates" && enCours) ? (
        <form
          aria-labelledby={id}
          onSubmit={vue === "ouvrir" ? ouvrir : enregistrerDates}
          className="space-y-4 border-t border-slate-200 pt-4"
        >
          <p className="text-sm text-slate-700">
            {vue === "ouvrir"
              ? "Ces dates sont indicatives : ajustez-les au calendrier officiel. Vous pourrez les modifier plus tard."
              : "Les nouvelles dates s’appliquent à toutes les classes de l’année."}
          </p>
          <ChampsPeriodes prefixe={id} periodes={vue === "ouvrir" ? modeleProchain : enCours!.periodes} />
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={envoi} className={principal}>
              {vue === "ouvrir" ? `Ouvrir l’année ${libelleOuverture}` : "Enregistrer les dates"}
            </button>
            <button type="button" className={`${bouton} text-slate-700 underline`} onClick={fermer}>
              Annuler
            </button>
          </div>
        </form>
      ) : null}

      {vue === "passage" && enCours ? (
        <>
          <form
            aria-label={`Préparer l’année ${prochaine}`}
            onSubmit={verifierPassage}
            hidden={recap !== null}
            className="space-y-5 border-t border-slate-200 pt-4"
          >
            <p className="text-sm text-slate-700">
              Chaque classe est recréée pour {prochaine} avec ses matières, ses coefficients et ses professeurs.
              Indiquez où vont les élèves. Rien ne change avant votre confirmation.
            </p>
            <ChampsPeriodes prefixe={`${id}-suivante`} periodes={modeleProchain} />
            <ul className="space-y-3">
              {classesEnCours.map((classe) => {
                const inscrits = eleves.filter((e) => e.classe_id === classe.id);
                const champClasse = `${id}-classe-${classe.id}`;
                return (
                  <li key={classe.id} className="rounded-xl border border-slate-200 p-4">
                    <p className="font-semibold text-slate-900">
                      {classe.nom}{" "}
                      <span className="font-normal text-slate-600">({pluriel(inscrits.length, "élève")})</span>
                    </p>
                    {inscrits.length > 0 ? (
                      <>
                        <label htmlFor={champClasse} className="mb-1 mt-2 block text-sm text-slate-700">
                          Les élèves de {classe.nom} passent en
                        </label>
                        <select
                          id={champClasse}
                          name={`classe-${classe.id}`}
                          required
                          defaultValue={destinationProposee(classe, classesEnCours)}
                          className={`${champ} sm:max-w-sm`}
                        >
                          <option value="">Choisissez</option>
                          {optionsClasses}
                          <option value="aucune">Sans classe (départ ou décision plus tard)</option>
                        </select>
                        <details className="mt-3">
                          <summary className="cursor-pointer py-2 text-sm font-semibold text-indigo-700">
                            Redoublants et cas particuliers de {classe.nom}
                          </summary>
                          <ul className="mt-2 grid gap-3 sm:grid-cols-2">
                            {inscrits.map((eleve) => (
                              <li key={eleve.inscription_id}>
                                <label
                                  htmlFor={`${id}-eleve-${eleve.inscription_id}`}
                                  className="mb-1 block break-words text-sm text-slate-700"
                                >
                                  {nomEleve(eleve)}
                                </label>
                                <select
                                  id={`${id}-eleve-${eleve.inscription_id}`}
                                  name={`eleve-${eleve.inscription_id}`}
                                  defaultValue=""
                                  className={champ}
                                >
                                  <option value="">Comme sa classe</option>
                                  <option value={classe.id}>Redouble ({classe.nom})</option>
                                  {classesEnCours
                                    .filter((c) => c.id !== classe.id)
                                    .map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.nom}
                                      </option>
                                    ))}
                                  <option value="aucune">Sans classe</option>
                                </select>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className={principal}>
                Vérifier avant de confirmer
              </button>
              <button type="button" className={`${bouton} text-slate-700 underline`} onClick={fermer}>
                Annuler
              </button>
            </div>
          </form>

          {recap ? (
            <div className="space-y-3 rounded-xl border border-amber-300 bg-amber-50 p-4">
              <h3 ref={titreRecap} tabIndex={-1} className="font-semibold text-slate-900">
                Clore {enCours.libelle} et ouvrir {prochaine} ?
              </h3>
              <ul className="list-disc space-y-1 pl-5 text-sm text-slate-800">
                {classesEnCours.map((classe) => {
                  const n = recap.destinations.filter((d) => d.classe_id === classe.id).length;
                  return (
                    <li key={classe.id}>
                      {classe.nom} {prochaine} : {pluriel(n, "élève")}
                    </li>
                  );
                })}
                <li>Sans classe : {pluriel(recap.destinations.filter((d) => !d.classe_id).length, "élève")}</li>
              </ul>
              {anneePasFinie && finAnnee ? (
                <p className="text-sm font-semibold text-amber-950">
                  Attention : {enCours.libelle} se termine le {dateLisible(finAnnee)}. Plus aucune note ne pourra y
                  être saisie après la confirmation.
                </p>
              ) : null}
              <p className="text-sm text-slate-800">
                {enCours.libelle} restera consultable, mais ne sera plus modifiable. Les codes de classe et les
                demandes en attente seront fermés. Cette action ne s’annule pas.
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={envoi} className={principal} onClick={confirmerPassage}>
                  Clore {enCours.libelle} et ouvrir {prochaine}
                </button>
                <button type="button" disabled={envoi} className={secondaire} onClick={() => setRecap(null)}>
                  Revenir à la répartition
                </button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {closes.length > 0 && vue === "resume" ? (
        <p className="text-sm text-slate-600">
          Années closes : {closes.map((a) => a.libelle).join(", ")}. Leurs classes restent consultables dans la
          liste ci-dessous.
        </p>
      ) : null}
    </section>
  );
}
