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
import { parLocale } from "@/lib/langue/formats";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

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
const dateHeure = parLocale((locale) => new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" }));
const messageErreur = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Date locale au format des champs date. */
function aujourdHui(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** Période qui contient ce jour, sinon la dernière commencée, sinon la première. */
export function periodeDuJour(trimestres: TrimestreClasse[], jour: string): string {
  const commencees = trimestres
    .filter((periode) => periode.date_debut !== null && periode.date_debut <= jour)
    .sort((a, b) => (a.date_debut! < b.date_debut! ? 1 : -1));
  return (
    commencees.find((periode) => periode.date_fin === null || periode.date_fin >= jour) ??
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
  const t = useT();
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
    charger().catch((cause: unknown) => setErreur(messageErreur(t, cause)));
  }, [charger, t]);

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
      setErreur(messageErreur(t, cause));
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
      }, t("Évaluation modifiée."));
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
    }, t("Évaluation créée en brouillon : saisissez les notes."));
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
        ? t("Pas de connexion : la publication attend que toutes les notes soient envoyées.")
        : t("Corrigez ou enregistrez d’abord les notes signalées."),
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
    }, t("Évaluation publiée : les élèves et leurs parents voient les notes."));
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
      }, t("Notes retirées aux élèves. L’évaluation est de nouveau un brouillon."));
    }
    return executer(async () => {
      await supprimerEvaluation(classeId, ouverte.id);
      setOuverteId(null);
      await charger();
      onNotesPubliees();
    }, t("Évaluation supprimée."));
  }

  async function fermer() {
    if (!(await notesEnregistrees(true))) return;
    setErreur(null);
    setStatut(null);
    setFormulaire(null);
    setOuverteId(null);
    charger().catch((cause: unknown) => setErreur(messageErreur(t, cause)));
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
        aria-label={valeurs ? t("Modifier l’évaluation") : t("Nouvelle évaluation")}
        className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
      >
        <fieldset>
          <legend className={libelle}>{t("Type")}</legend>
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
                {t(type.label)}</label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          {valeurs ? null : (
            <div>
              <label htmlFor="eval-matiere" className={libelle}>{t("Matière")}</label>
              <select id="eval-matiere" name="matiere_id" required className={champ}>
                {miennes.map((m) => (
                  <option key={m.matiere_id} value={m.matiere_id}>{t(m.matiere_nom)}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="eval-periode" className={libelle}>{t("Période")}</label>
            <select
              id="eval-periode"
              name="trimestre_id"
              required
              defaultValue={valeurs?.trimestre_id ?? periodeDuJour(trimestres, jour)}
              className={champ}
            >
              {trimestres.map((periode) => (
                <option key={periode.id} value={periode.id}>{t(periode.nom)}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="eval-date" className={libelle}>{t("Date")}</label>
            <input id="eval-date" name="date_evaluation" type="date" required defaultValue={jour} className={champ} />
          </div>
          <div>
            <label htmlFor="eval-bareme" className={libelle}>{t("Notée sur")}</label>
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
            <label htmlFor="eval-titre" className={libelle}>{t("Titre (facultatif)")}</label>
            <input
              id="eval-titre"
              name="titre"
              maxLength={80}
              defaultValue={valeurs?.titre ?? ""}
              aria-describedby="eval-titre-aide"
              className={champ}
            />
            <p id="eval-titre-aide" className="mt-1 text-sm text-slate-600">
              {t("Laissé vide : « Interrogation 1 », « Devoir 2 »…")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={envoi} className={principal}>
            {valeurs ? t("Enregistrer les changements") : t("Créer et saisir les notes")}
          </button>
          <button type="button" onClick={() => setFormulaire(null)} className={secondaire}>
            {t("Annuler")}
          </button>
        </div>
      </form>
    );
  }

  const textesConfirmation = {
    absents: {
      titre: t("{0} élève(s) sans note", manquantes),
      texte: t("Ils seront marqués absents, avec 0 par défaut, puis l’évaluation sera publiée. Vous pourrez corriger ensuite."),
      action: t("Marquer absents et publier"),
    },
    retirer: {
      titre: t("Retirer les notes aux élèves ?"),
      texte: t("Elles ne compteront plus dans les moyennes jusqu’à la prochaine publication. Vos saisies sont conservées."),
      action: t("Retirer les notes"),
    },
    supprimer: {
      titre: t("Supprimer cette évaluation ?"),
      texte: t("Toutes ses notes seront supprimées. Si elle a déjà été publiée, l’historique en garde la trace."),
      action: t("Supprimer l’évaluation"),
    },
  }[confirmation ?? "supprimer"];

  return (
    <section
      aria-labelledby="evaluations-titre"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="evaluations-titre" className="text-2xl font-bold">{t("Évaluations")}</h2>
        {!ouverte && !lectureSeule && pretes && formulaire !== "creer" ? (
          <button type="button" onClick={() => setFormulaire("creer")} className={principal}>
            {t("Nouvelle évaluation")}
          </button>
        ) : null}
      </div>

      {erreur ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t(erreur)}</p>
      ) : null}
      <p role="status" className="text-sm text-emerald-800 empty:hidden">{statut}</p>

      {!pretes && !lectureSeule ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          {matieres.length === 0
            ? t("Ajoutez d’abord une matière dans l’onglet Réglages.")
            : miennes.length === 0
            ? t("Seul le professeur d’une matière saisit et corrige ses notes. Aucune matière ne vous est attribuée dans cette classe : l’administration les attribue dans l’onglet Réglages.")
            : t("Ajoutez d’abord une période (trimestre ou semestre) dans l’onglet Réglages.")}
        </p>
      ) : null}

      {ouverte ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 ref={titreGrille} tabIndex={-1} className="text-base font-semibold text-slate-900 outline-none">
                {ouverte.titre} — {t(ouverte.matiere_nom)}</h3>
              <p className="text-sm text-slate-700">
                {t("{0} · {1} · {2} · {3}/{4} élèves saisis", t(ouverte.trimestre_nom), dateCourte(ouverte.date_evaluation), ouverte.publiee_le ? t("Publiée") : t("Brouillon, invisible des élèves"), ouverte.saisies, ouverte.effectif)}
              </p>
            </div>
            <button type="button" onClick={() => void fermer()} className={secondaire}>
              {t("Retour aux évaluations")}
            </button>
          </div>
          {consultation && !lectureSeule ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
              {t("Consultation : seul le professeur de la matière{0} peut modifier ces notes. En cas d’erreur, prévenez-le.", matiereOuverte?.professeur_nom ? ` (${matiereOuverte.professeur_nom})` : "")}
            </p>
          ) : null}
          {ouverte.publiee_le && !consultation ? (
            <p className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              {t("Les notes sont publiées : une correction est visible tout de suite par l’élève et reste dans l’historique.")}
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
                  {t("Retirer aux élèves")}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={envoi || ouverte.effectif === 0}
                  onClick={() => void demanderPublication()}
                  className={principal}
                >
                  {t("Publier les notes")}
                </button>
              )}
              {formulaire === "modifier" ? null : (
                <button type="button" onClick={() => setFormulaire("modifier")} className={secondaire}>
                  {t("Modifier l’évaluation")}
                </button>
              )}
              <button
                type="button"
                disabled={envoi}
                onClick={() => demander("supprimer")}
                className="min-h-11 rounded-xl border border-red-300 px-4 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60"
              >
                {t("Supprimer")}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          {formulaire === "creer" ? champsEvaluation(null) : null}
          {evaluations === null ? (
            erreur ? null : <p role="status" className="text-sm text-slate-600">{t("Chargement des évaluations…")}</p>
          ) : evaluations.length === 0 ? (
            <p className="text-sm text-slate-700">{t("Aucune évaluation pour cette classe.")}</p>
          ) : (
            <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200">
              {evaluations.map((e) => {
                const enAttente = compte ? lireNotesEnAttente(compte, e.id).length : 0;
                return (
                <li key={e.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-48 flex-1">
                    <p className="font-semibold text-slate-900">{t(e.matiere_nom)} — {e.titre}</p>
                    <p className="text-sm text-slate-700">
                      {t("{0} · {1} · {2}/{3} élèves saisis{4}", t(e.trimestre_nom), dateCourte(e.date_evaluation), e.saisies, e.effectif, e.absents > 0 ? t(" · {0} absent(s)", e.absents) : "")}
                    </p>
                    {enAttente > 0 ? (
                      <p className="text-sm font-semibold text-amber-900">
                        {t("{0} note(s) gardée(s) sur cet appareil : ouvrez l’évaluation pour les envoyer.", enAttente)}
                      </p>
                    ) : null}
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-sm font-medium ${
                      e.publiee_le ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"
                    }`}
                  >
                    {e.publiee_le ? t("Publiée") : t("Brouillon")}
                  </span>
                  <button
                    type="button"
                    aria-label={t("Ouvrir {0}, {1}", e.titre, t(e.matiere_nom))}
                    onClick={() => {
                      setStatut(null);
                      setErreur(null);
                      setFormulaire(null);
                      setOuverteId(e.id);
                    }}
                    className={secondaire}
                  >
                    {t("Ouvrir")}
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
                .catch((cause: unknown) => setErreur(messageErreur(t, cause)));
            }}
            className="rounded-xl border border-slate-200 p-4"
          >
            <summary className="cursor-pointer text-sm font-semibold text-slate-900">
              {t("Historique des notes publiées")}
            </summary>
            {journal === null ? (
              <p className="mt-3 text-sm text-slate-600">{t("Chargement…")}</p>
            ) : journal.length === 0 ? (
              <p className="mt-3 text-sm text-slate-700">{t("Aucun changement pour l’instant.")}</p>
            ) : (
              <ol className="mt-3 space-y-3 text-sm text-slate-800">
                {journal.map((c) => (
                  <li key={c.id}>
                    <p className="font-medium text-slate-900">
                      {t(ACTIONS[c.action])}{c.eleve ? ` — ${c.eleve}` : ""}{c.avant || c.apres ? ` : ${c.avant ?? t("sans note")} → ${c.apres ?? t("supprimée")}` : ""}</p>
                    <p>
                      {c.evaluation} · {dateHeure(t).format(new Date(c.cree_le))} · {c.auteur ?? t("Compte supprimé ou sans nom")}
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
          <button type="button" onClick={() => dialogue.current?.close()} className={secondaire}>{t("Annuler")}</button>
          <button type="button" onClick={() => void confirmer()} className={principal}>
            {textesConfirmation.action}
          </button>
        </div>
      </dialog>
    </section>
  );
}
