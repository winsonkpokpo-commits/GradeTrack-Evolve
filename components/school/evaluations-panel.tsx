"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";

import { GrilleNotes, type FinSaisie } from "@/components/school/grille-notes";
import {
  creerEvaluation,
  fetchEvaluations,
  fetchJournalNotes,
  modifierEvaluation,
  publierEvaluation,
  supprimerEvaluation,
  type ChangementNote,
  type Evaluation,
  type EvaluationSaisie,
  type ProfesseurMatiere,
  type TypeEvaluation,
} from "@/lib/api/evaluations";
import { compteConnecte } from "@/lib/api/client";
import { lireNotesEnAttente } from "@/lib/classe/notes-en-attente";
import type { TrimestreClasse } from "@/lib/api/ecole";

const TYPES: { id: TypeEvaluation; label: string }[] = [
  { id: "interrogation", label: "Interrogation" },
  { id: "devoir", label: "Devoir surveillé" },
  { id: "composition", label: "Composition" },
];

const ACTIONS: Record<ChangementNote["action"], string> = {
  publication: "Publication",
  retrait: "Retrait aux élèves",
  modification: "Évaluation modifiée",
  note: "Note modifiée",
  suppression: "Suppression",
};

const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600";
const libelle = "mb-1 block text-sm font-medium text-slate-800";
const principal =
  "min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60";
const secondaire =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60";

const dateCourte = (jour: string) => jour.split("-").reverse().join("/");
const dateHeure = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" });
const messageErreur = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.";

/** Date locale au format des champs date. */
function aujourdHui(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Période qui contient ce jour, sinon la dernière commencée, sinon la première. */
export function periodeDuJour(trimestres: TrimestreClasse[], jour: string): string {
  const commencees = trimestres
    .filter((t) => t.date_debut !== null && t.date_debut <= jour)
    .sort((a, b) => (a.date_debut! < b.date_debut! ? 1 : -1));
  return (
    commencees.find((t) => t.date_fin === null || t.date_fin >= jour) ??
    commencees[0] ??
    trimestres[0]
  )?.id ?? "";
}

type EvaluationsPanelProps = {
  classeId: string;
  /** Matières de la classe et leur professeur, seul à modifier les notes. */
  matieres: ProfesseurMatiere[];
  trimestres: TrimestreClasse[];
  lectureSeule: boolean;
  /** Les notes visibles des élèves ont changé. */
  onNotesPubliees: () => void;
};

export function EvaluationsPanel({
  classeId,
  matieres,
  trimestres,
  lectureSeule,
  onNotesPubliees,
}: EvaluationsPanelProps) {
  const [evaluations, setEvaluations] = useState<Evaluation[] | null>(null);
  const [ouverteId, setOuverteId] = useState<string | null>(null);
  const [formulaire, setFormulaire] = useState<"creer" | "modifier" | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<"absents" | "retirer" | "supprimer" | null>(null);
  const [journal, setJournal] = useState<ChangementNote[] | null>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const titreGrille = useRef<HTMLHeadingElement>(null);
  const terminer = useRef<(() => Promise<FinSaisie>) | null>(null);
  const [compte, setCompte] = useState<string | null>(null);
  const ouverte = evaluations?.find((e) => e.id === ouverteId) ?? null;

  const charger = useCallback(async () => {
    setEvaluations(await fetchEvaluations(classeId));
  }, [classeId]);

  useEffect(() => {
    charger().catch((cause: unknown) => setErreur(messageErreur(cause)));
  }, [charger]);

  useEffect(() => {
    compteConnecte().then(setCompte, () => undefined);
  }, []);

  useEffect(() => {
    if (ouverteId) titreGrille.current?.focus();
  }, [ouverteId]);

  async function executer(action: () => Promise<void>, message: string) {
    setEnvoi(true);
    setErreur(null);
    setStatut(null);
    try {
      await action();
      setStatut(message);
      setJournal(null);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const donnees: EvaluationSaisie = {
      trimestre_id: String(form.get("trimestre_id")),
      type: String(form.get("type")) as TypeEvaluation,
      titre: String(form.get("titre") ?? "").trim() || null,
      date_evaluation: String(form.get("date_evaluation")),
      bareme: Number(form.get("bareme")),
    };
    if (formulaire === "modifier" && ouverte) {
      await executer(async () => {
        await modifierEvaluation(classeId, ouverte.id, donnees);
        await charger();
        setFormulaire(null);
        if (ouverte.publiee_le) onNotesPubliees();
      }, "Évaluation modifiée.");
      return;
    }
    await executer(async () => {
      const { id } = await creerEvaluation(classeId, {
        ...donnees,
        matiere_id: String(form.get("matiere_id")),
      });
      await charger();
      setFormulaire(null);
      setOuverteId(id);
    }, "Évaluation créée en brouillon : saisissez les notes.");
  }

  function demander(quoi: "absents" | "retirer" | "supprimer") {
    setConfirmation(quoi);
    dialogue.current?.showModal();
  }

  /** Attend l'enregistrement des notes ; signale celles qui le bloquent. Hors connexion, seule la sortie est permise. */
  async function notesEnregistrees(sortie = false): Promise<boolean> {
    const fin = terminer.current ? await terminer.current() : "ok";
    if (fin === "ok" || (sortie && fin === "attente")) return true;
    setErreur(
      fin === "attente"
        ? "Pas de connexion : la publication attend que toutes les notes soient envoyées."
        : "Corrigez ou enregistrez d’abord les notes signalées.",
    );
    return false;
  }

  async function demanderPublication() {
    if (!(await notesEnregistrees())) return;
    if (manquantes > 0) demander("absents");
    else await publier(false);
  }

  async function publier(absents: boolean) {
    if (!ouverte || !(await notesEnregistrees())) return;
    await executer(async () => {
      await publierEvaluation(classeId, ouverte.id, true, absents);
      await charger();
      onNotesPubliees();
    }, "Évaluation publiée : les élèves et leurs parents voient les notes.");
  }

  async function confirmer() {
    dialogue.current?.close();
    if (!ouverte) return;
    if (confirmation === "absents") return publier(true);
    if (confirmation === "retirer") {
      return executer(async () => {
        await publierEvaluation(classeId, ouverte.id, false);
        await charger();
        onNotesPubliees();
      }, "Notes retirées aux élèves. L’évaluation est de nouveau un brouillon.");
    }
    return executer(async () => {
      await supprimerEvaluation(classeId, ouverte.id);
      setOuverteId(null);
      await charger();
      onNotesPubliees();
    }, "Évaluation supprimée.");
  }

  async function fermer() {
    if (!(await notesEnregistrees(true))) return;
    setErreur(null);
    setStatut(null);
    setFormulaire(null);
    setOuverteId(null);
    charger().catch((cause: unknown) => setErreur(messageErreur(cause)));
  }

  const manquantes = ouverte ? ouverte.effectif - ouverte.saisies : 0;
  const miennes = matieres.filter((m) => m.a_moi);
  const pretes = miennes.length > 0 && trimestres.length > 0;
  const matiereOuverte = matieres.find((m) => m.matiere_id === ouverte?.matiere_id);
  const consultation = lectureSeule || !matiereOuverte?.a_moi;

  function champsEvaluation(valeurs: Evaluation | null) {
    const jour = valeurs?.date_evaluation ?? aujourdHui();
    return (
      <form
        onSubmit={soumettre}
        aria-label={valeurs ? "Modifier l’évaluation" : "Nouvelle évaluation"}
        className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
      >
        <fieldset>
          <legend className={libelle}>Type</legend>
          <div className="flex flex-wrap gap-x-5">
            {TYPES.map((type) => (
              <label key={type.id} className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-900">
                <input
                  type="radio"
                  name="type"
                  value={type.id}
                  defaultChecked={(valeurs?.type ?? "interrogation") === type.id}
                  className="h-5 w-5"
                />
                {type.label}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {valeurs ? null : (
            <div>
              <label htmlFor="eval-matiere" className={libelle}>Matière</label>
              <select id="eval-matiere" name="matiere_id" required className={champ}>
                {miennes.map((m) => (
                  <option key={m.matiere_id} value={m.matiere_id}>{m.matiere_nom}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="eval-periode" className={libelle}>Période</label>
            <select
              id="eval-periode"
              name="trimestre_id"
              required
              defaultValue={valeurs?.trimestre_id ?? periodeDuJour(trimestres, jour)}
              className={champ}
            >
              {trimestres.map((t) => (
                <option key={t.id} value={t.id}>{t.nom}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="eval-date" className={libelle}>Date</label>
            <input id="eval-date" name="date_evaluation" type="date" required defaultValue={jour} className={champ} />
          </div>
          <div>
            <label htmlFor="eval-bareme" className={libelle}>Notée sur</label>
            <input
              id="eval-bareme"
              name="bareme"
              type="number"
              inputMode="decimal"
              min="1"
              max="100"
              step="0.5"
              required
              defaultValue={valeurs?.bareme ?? 20}
              className={champ}
            />
          </div>
          <div>
            <label htmlFor="eval-titre" className={libelle}>Titre (facultatif)</label>
            <input
              id="eval-titre"
              name="titre"
              maxLength={80}
              defaultValue={valeurs?.titre ?? ""}
              aria-describedby="eval-titre-aide"
              className={champ}
            />
            <p id="eval-titre-aide" className="mt-1 text-sm text-slate-600">
              Laissé vide : « Interrogation 1 », « Devoir 2 »…
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={envoi} className={principal}>
            {valeurs ? "Enregistrer les changements" : "Créer et saisir les notes"}
          </button>
          <button type="button" onClick={() => setFormulaire(null)} className={secondaire}>
            Annuler
          </button>
        </div>
      </form>
    );
  }

  const textesConfirmation = {
    absents: {
      titre: `${manquantes} élève(s) sans note`,
      texte: "Ils seront marqués absents, avec 0 par défaut, puis l’évaluation sera publiée. Vous pourrez corriger ensuite.",
      action: "Marquer absents et publier",
    },
    retirer: {
      titre: "Retirer les notes aux élèves ?",
      texte: "Elles ne compteront plus dans les moyennes jusqu’à la prochaine publication. Vos saisies sont conservées.",
      action: "Retirer les notes",
    },
    supprimer: {
      titre: "Supprimer cette évaluation ?",
      texte: "Toutes ses notes seront supprimées. Si elle a déjà été publiée, l’historique en garde la trace.",
      action: "Supprimer l’évaluation",
    },
  }[confirmation ?? "supprimer"];

  return (
    <section
      aria-labelledby="evaluations-titre"
      className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="evaluations-titre" className="text-lg font-semibold text-slate-900">Évaluations</h2>
        {!ouverte && !lectureSeule && pretes && formulaire !== "creer" ? (
          <button type="button" onClick={() => setFormulaire("creer")} className={principal}>
            Nouvelle évaluation
          </button>
        ) : null}
      </div>

      {erreur ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{erreur}</p>
      ) : null}
      <p role="status" className="text-sm text-emerald-800 empty:hidden">{statut}</p>

      {!pretes && !lectureSeule ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          {matieres.length === 0
            ? "Ajoutez d’abord une matière dans l’onglet Référentiel & Équipe."
            : miennes.length === 0
            ? "Seul le professeur d’une matière saisit et corrige ses notes. Aucune matière ne vous est attribuée dans cette classe : l’administration les attribue dans l’onglet Référentiel & Équipe."
            : "Ajoutez d’abord une période (trimestre ou semestre) dans l’onglet Référentiel & Équipe."}
        </p>
      ) : null}

      {ouverte ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 ref={titreGrille} tabIndex={-1} className="text-base font-semibold text-slate-900 outline-none">
                {ouverte.titre} — {ouverte.matiere_nom}
              </h3>
              <p className="text-sm text-slate-700">
                {ouverte.trimestre_nom} · {dateCourte(ouverte.date_evaluation)} ·{" "}
                {ouverte.publiee_le ? "Publiée" : "Brouillon, invisible des élèves"} · {ouverte.saisies}/{ouverte.effectif}{" "}
                élèves saisis
              </p>
            </div>
            <button type="button" onClick={() => void fermer()} className={secondaire}>
              Retour aux évaluations
            </button>
          </div>
          {consultation && !lectureSeule ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
              Consultation : seul le professeur de la matière
              {matiereOuverte?.professeur_nom ? ` (${matiereOuverte.professeur_nom})` : ""} peut modifier ces notes.
              En cas d’erreur, prévenez-le.
            </p>
          ) : null}
          {ouverte.publiee_le && !consultation ? (
            <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              Les notes sont publiées : une correction est visible tout de suite par l’élève et reste dans l’historique.
            </p>
          ) : null}
          {formulaire === "modifier" ? champsEvaluation(ouverte) : null}
          <GrilleNotes
            key={`${ouverte.id}-${ouverte.publiee_le}`}
            classeId={classeId}
            evaluation={ouverte}
            lectureSeule={consultation}
            terminer={terminer}
            onSaisies={(saisies) =>
              setEvaluations((liste) =>
                liste?.map((e) => (e.id === ouverte.id ? { ...e, saisies } : e)) ?? null,
              )
            }
          />
          {consultation ? null : (
            <div className="flex flex-wrap gap-3 border-t border-slate-200 pt-4">
              {ouverte.publiee_le ? (
                <button type="button" disabled={envoi} onClick={() => demander("retirer")} className={secondaire}>
                  Retirer aux élèves
                </button>
              ) : (
                <button
                  type="button"
                  disabled={envoi || ouverte.effectif === 0}
                  onClick={() => void demanderPublication()}
                  className={principal}
                >
                  Publier les notes
                </button>
              )}
              {formulaire === "modifier" ? null : (
                <button type="button" onClick={() => setFormulaire("modifier")} className={secondaire}>
                  Modifier l’évaluation
                </button>
              )}
              <button
                type="button"
                disabled={envoi}
                onClick={() => demander("supprimer")}
                className="min-h-11 rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60"
              >
                Supprimer
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {formulaire === "creer" ? champsEvaluation(null) : null}
          {evaluations === null ? (
            erreur ? null : <p role="status" className="text-sm text-slate-600">Chargement des évaluations…</p>
          ) : evaluations.length === 0 ? (
            <p className="text-sm text-slate-700">Aucune évaluation pour cette classe.</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {evaluations.map((e) => {
                const enAttente = compte ? lireNotesEnAttente(compte, e.id).length : 0;
                return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold text-slate-900">{e.matiere_nom} — {e.titre}</p>
                    <p className="text-sm text-slate-700">
                      {e.trimestre_nom} · {dateCourte(e.date_evaluation)} · {e.saisies}/{e.effectif} élèves saisis
                      {e.absents > 0 ? ` · ${e.absents} absent(s)` : ""}
                    </p>
                    {enAttente > 0 ? (
                      <p className="text-sm font-semibold text-amber-900">
                        {enAttente} note(s) gardée(s) sur cet appareil : ouvrez l’évaluation pour les envoyer.
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-medium ${
                      e.publiee_le ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"
                    }`}
                  >
                    {e.publiee_le ? "Publiée" : "Brouillon"}
                  </span>
                  <button
                    type="button"
                    aria-label={`Ouvrir ${e.titre}, ${e.matiere_nom}`}
                    onClick={() => {
                      setStatut(null);
                      setErreur(null);
                      setFormulaire(null);
                      setOuverteId(e.id);
                    }}
                    className={secondaire}
                  >
                    Ouvrir
                  </button>
                </li>
                );
              })}
            </ul>
          )}
          <details
            onToggle={(event) => {
              if (!event.currentTarget.open || journal) return;
              fetchJournalNotes(classeId)
                .then(setJournal)
                .catch((cause: unknown) => setErreur(messageErreur(cause)));
            }}
            className="rounded-xl border border-slate-200 p-4"
          >
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">
              Historique des notes publiées
            </summary>
            {journal === null ? (
              <p className="mt-3 text-sm text-slate-600">Chargement…</p>
            ) : journal.length === 0 ? (
              <p className="mt-3 text-sm text-slate-700">Aucun changement pour l’instant.</p>
            ) : (
              <ol className="mt-3 space-y-3 text-sm text-slate-800">
                {journal.map((c) => (
                  <li key={c.id}>
                    <p className="font-medium text-slate-900">
                      {ACTIONS[c.action]}
                      {c.eleve ? ` — ${c.eleve}` : ""}
                      {c.avant || c.apres ? ` : ${c.avant ?? "sans note"} → ${c.apres ?? "supprimée"}` : ""}
                    </p>
                    <p>
                      {c.evaluation} · {dateHeure.format(new Date(c.cree_le))} · {c.auteur ?? "Compte supprimé ou sans nom"}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </details>
        </>
      )}

      <dialog
        ref={dialogue}
        aria-labelledby="evaluation-confirmation"
        className="modern-dialog m-auto w-[min(28rem,calc(100vw-2rem))] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h3 id="evaluation-confirmation" className="text-lg font-semibold">{textesConfirmation.titre}</h3>
        <p className="mt-2 text-sm text-slate-700">{textesConfirmation.texte}</p>
        <div className="mt-5 flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => dialogue.current?.close()} className={secondaire}>Annuler</button>
          <button type="button" onClick={() => void confirmer()} className={principal}>
            {textesConfirmation.action}
          </button>
        </div>
      </dialog>
    </section>
  );
}
