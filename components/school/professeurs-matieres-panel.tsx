"use client";

import { useEffect, useState, type FormEvent } from "react";

import { fetchProfesseursClasse, type ProfesseurClasse } from "@/lib/api/code-classe";
import { attribuerMatieres, type ProfesseurMatiere } from "@/lib/api/evaluations";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const messageErreur = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** L'administration choisit le professeur de chaque matière, seul à modifier ses notes. */
export function ProfesseursMatieresPanel({
  classeId,
  matieres,
  lectureSeule,
  onChange,
}: {
  classeId: string;
  matieres: ProfesseurMatiere[];
  lectureSeule: boolean;
  onChange: () => Promise<void>;
}) {
  const t = useT();
  const [professeurs, setProfesseurs] = useState<ProfesseurClasse[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState("");

  // `matieres` est rechargé avec la classe : l'équipe a pu changer aussi.
  useEffect(() => {
    let actif = true;
    fetchProfesseursClasse(classeId)
      .then((liste) => {
        if (actif) setProfesseurs(liste);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      });
    return () => {
      actif = false;
    };
  }, [classeId, matieres, t]);

  async function enregistrer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const changements = matieres
      .map((m) => ({
        matiere_id: m.matiere_id,
        professeur_id: String(form.get(m.matiere_id) ?? "") || null,
      }))
      .filter((c, i) => c.professeur_id !== matieres[i].professeur_id);
    setErreur(null);
    setStatut("");
    if (changements.length === 0) {
      setStatut(t("Aucun changement à enregistrer."));
      return;
    }
    setEnvoi(true);
    try {
      await attribuerMatieres(classeId, changements);
      await onChange();
      setStatut(t("Professeurs enregistrés."));
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  const sansProfesseur = matieres.filter((m) => !m.professeur_id).length;

  return (
    <section
      aria-labelledby="profs-matieres-titre"
      className="space-y-3 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <h2 id="profs-matieres-titre" className="text-2xl font-bold">
        {t("Professeur de chaque matière")}
      </h2>
      <p className="text-sm text-slate-700">
        {t("Seul le professeur d’une matière saisit et corrige ses notes. L’administration les consulte.")}
      </p>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">{t(erreur)}</p>
      ) : null}
      <p role="status" className="text-sm text-emerald-800 empty:hidden">{statut}</p>
      {matieres.length === 0 ? (
        <p className="text-sm text-slate-700">{t("Ajoutez d’abord les matières de la classe.")}</p>
      ) : professeurs === null ? (
        erreur ? null : <p className="text-sm text-slate-600">{t("Chargement…")}</p>
      ) : professeurs.length === 0 ? (
        <p className="text-sm text-slate-700">{t("Ajoutez d’abord un professeur à la classe.")}</p>
      ) : (
        <form onSubmit={enregistrer} aria-labelledby="profs-matieres-titre" className="space-y-3">
          {sansProfesseur > 0 ? (
            <p className="text-sm font-medium text-amber-900">
              {t("{0} matière(s) sans professeur : personne ne peut y saisir de notes.", sansProfesseur)}
            </p>
          ) : null}
          {matieres.map((m) => (
            <div key={m.matiere_id} className="grid items-center gap-1 sm:grid-cols-2 sm:gap-3">
              <label htmlFor={`prof-${m.matiere_id}`} className="text-sm font-medium text-slate-900">
                {t(m.matiere_nom)}</label>
              <select
                // Repart de la valeur enregistrée quand elle change.
                key={m.professeur_id ?? ""}
                id={`prof-${m.matiere_id}`}
                name={m.matiere_id}
                defaultValue={m.professeur_id ?? ""}
                disabled={lectureSeule}
                className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
              >
                <option value="">{t("Aucun professeur")}</option>
                {professeurs.map((p) => (
                  <option key={p.professeur_id} value={p.professeur_id}>
                    {[p.prenom, p.nom].filter(Boolean).join(" ") || p.specialite || t("Professeur sans nom")}
                  </option>
                ))}
              </select>
            </div>
          ))}
          {lectureSeule ? null : (
            <button
              type="submit"
              disabled={envoi}
              className="min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-60"
            >
              {envoi ? t("Enregistrement…") : t("Enregistrer les professeurs")}
            </button>
          )}
        </form>
      )}
    </section>
  );
}
