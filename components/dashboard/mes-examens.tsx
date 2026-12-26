"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { BellRing, CalendarPlus, Trash2 } from "lucide-react";

import { PastilleMatiere } from "@/components/school/pastille-matiere";
import { boutonPrincipal, petitAction, petitNeutre } from "@/components/ui/boutons";
import { fetchExamens, noterExamen, retirerExamen, type Examen } from "@/lib/api/examens";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";
import { jourLong, maintenant } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";
import { calendrierExamen, couleurDecompte, joursAvant } from "@/lib/planification/examens";

const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";
const TITRES = ["Examen blanc", "Composition", "Devoir surveillé"];
/** Sur l'accueil : seulement ce qui approche. */
const JOURS_ACCUEIL = 30;

/** Les examens et leur décompte. `onChange` : la semaine proposée doit être recalculée. */
export function MesExamens({ accueil = false, onChange }: { accueil?: boolean; onChange?: () => void }) {
  const t = useT();
  const [examens, setExamens] = useState<Examen[] | null>(null);
  const [matieres, setMatieres] = useState<MatiereOption[]>([]);
  const [titre, setTitre] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const entete = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let actif = true;
    fetchExamens()
      .then((lus) => actif && setExamens(lus))
      .catch(() => {
        if (!actif) return;
        setExamens([]);
        setErreur(t("Vos examens n’ont pas pu être chargés. Actualisez la page dans un instant."));
      });
    if (!accueil) fetchMatieres().then((lues) => actif && setMatieres(lues)).catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [accueil, t]);

  if (!examens) return null;
  const visibles = accueil ? examens.filter((e) => joursAvant(e.date_examen) <= JOURS_ACCUEIL).slice(0, 3) : examens;
  if (accueil && visibles.length === 0) return null;

  async function executer(action: () => Promise<void>, confirmation: string) {
    setErreur(null);
    setMessage("");
    setEnvoi(true);
    try {
      await action();
      setMessage(confirmation);
      onChange?.();
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
    } finally {
      setEnvoi(false);
    }
  }

  function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const donnees = new FormData(form);
    void executer(async () => {
      const nouveau = await noterExamen({
        titre: titre.trim(),
        date_examen: String(donnees.get("date_examen")),
        matiere_id: String(donnees.get("matiere_id") ?? "") || null,
      });
      setExamens((avant) => [...(avant ?? []), nouveau].sort((a, b) => a.date_examen.localeCompare(b.date_examen)));
      form.reset();
      setTitre("");
    }, t("Examen noté. Le planning en tient compte."));
  }

  function retirer(examen: Examen) {
    void executer(async () => {
      await retirerExamen(examen.id);
      setExamens((avant) => (avant ?? []).filter((e) => e.id !== examen.id));
      // Le bouton pressé disparaît : le clavier et le lecteur d'écran restent ici.
      entete.current?.focus();
    }, t("Examen retiré."));
  }

  function versCalendrier(examen: Examen) {
    const nom = examen.matiere_nom ? `${t(examen.titre)}, ${t(examen.matiere_nom)}` : t(examen.titre);
    const url = URL.createObjectURL(new Blob([calendrierExamen(examen, nom)], { type: "text/calendar;charset=utf-8" }));
    const lien = document.createElement("a");
    lien.href = url;
    lien.download = "examen.ics";
    lien.click();
    // Le téléphone doit avoir le temps d'ouvrir le fichier.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  return (
    <section aria-labelledby="titre-examens" className="rounded-3xl bg-sauge p-5 text-indigo-900 sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-bold focus:outline-none" id="titre-examens" ref={entete} tabIndex={-1}>
          {t("Mes examens")}
        </h2>
        {accueil ? (
          <Link className={petitNeutre} href="/dashboard/planification">
            {t("Voir mon planning")}
          </Link>
        ) : null}
      </div>
      {visibles.length ? (
        <ul className="mt-4 grid gap-3 lg:grid-cols-2">
          {visibles.map((examen) => (
            <LigneExamen
              envoi={envoi}
              examen={examen}
              key={examen.id}
              onCalendrier={accueil ? undefined : versCalendrier}
              onRetirer={accueil ? undefined : retirer}
            />
          ))}
        </ul>
      ) : (
        <p className="mt-1 max-w-prose text-pretty">
          {t("Notez la date d’un examen : GradeTrack compte les jours et ajoute des révisions avant.")}
        </p>
      )}
      {erreur ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}
      <p className="mt-3 font-medium empty:hidden" role="status">
        {message}
      </p>
      {accueil ? null : (
        <details className="mt-4 rounded-2xl bg-white p-4">
          <summary className="min-h-6 cursor-pointer font-bold">{t("Noter un examen")}</summary>
          <form aria-labelledby="titre-examens" className="mt-4 grid gap-4 sm:grid-cols-2" onSubmit={soumettre}>
            <div className="grid gap-2 sm:col-span-2">
              <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
                <span>{t("Quel examen ?")}</span>
                <input
                  className={champ}
                  maxLength={80}
                  name="titre"
                  onChange={(e) => setTitre(e.target.value)}
                  required
                  value={titre}
                />
              </label>
              <div className="flex flex-wrap gap-2">
                {TITRES.map((nom) => (
                  <button className={petitAction} key={nom} onClick={() => setTitre(t(nom))} type="button">
                    {t(nom)}
                  </button>
                ))}
              </div>
            </div>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>{t("Date")}</span>
              <input className={champ} min={maintenant().jour} name="date_examen" required type="date" />
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
              <span>{t("Matière")}</span>
              <select className={champ} name="matiere_id">
                <option value="">{t("Toutes les matières")}</option>
                {matieres.map((m) => (
                  <option key={m.id} value={m.id}>
                    {t(m.nom)}
                  </option>
                ))}
              </select>
            </label>
            <div className="sm:col-span-2">
              <button className={boutonPrincipal} disabled={envoi} type="submit">
                <CalendarPlus aria-hidden="true" className="h-4 w-4" />
                {envoi ? t("Enregistrement…") : t("Noter cet examen")}
              </button>
            </div>
          </form>
        </details>
      )}
      {!accueil && visibles.length ? (
        <p className="mt-3 max-w-prose text-pretty text-sm">
          {t("GradeTrack ne peut pas encore faire sonner votre téléphone. « Me rappeler » ajoute l’examen à votre calendrier, qui vous prévient 7 jours avant, 3 jours avant et la veille.")}
        </p>
      ) : null}
    </section>
  );
}

function LigneExamen({
  examen,
  envoi,
  onCalendrier,
  onRetirer,
}: {
  examen: Examen;
  envoi: boolean;
  onCalendrier?: (examen: Examen) => void;
  onRetirer?: (examen: Examen) => void;
}) {
  const t = useT();
  const jours = joursAvant(examen.date_examen);
  return (
    <li className="flex items-stretch gap-4 overflow-hidden rounded-2xl bg-white">
      <p className={`grid w-24 shrink-0 place-content-center p-2 text-center font-semibold leading-tight ${couleurDecompte(jours)}`}>
        {jours > 1 ? (
          <>
            <span className="block text-sm">{t("dans")}</span>{" "}
            <span className="block font-titre text-4xl font-bold tabular-nums leading-none">{jours}</span>{" "}
            <span className="block text-sm">{t("jours")}</span>
          </>
        ) : (
          <span className="text-base">{jours === 1 ? t("Demain") : t("Aujourd’hui")}</span>
        )}
      </p>
      <div className="min-w-0 flex-1 py-4 pr-4">
        <p className="break-words text-lg font-bold">{t(examen.titre)}</p>
        <p className="first-letter:uppercase">{jourLong(examen.date_examen, t)}</p>
        <p className="mt-1.5 flex items-center gap-2 text-sm text-slate-800">
          {examen.matiere_nom ? <PastilleMatiere nom={examen.matiere_nom} petite /> : null}
          {examen.matiere_nom ? t(examen.matiere_nom) : t("Toutes les matières")}
        </p>
        {onCalendrier && onRetirer ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {jours > 0 ? (
              <button
                aria-label={t("Me rappeler : {0}", t(examen.titre))}
                className={petitAction}
                onClick={() => onCalendrier(examen)}
                type="button"
              >
                <BellRing aria-hidden="true" className="h-4 w-4" />
                {t("Me rappeler")}
              </button>
            ) : null}
            <button
              aria-label={t("Retirer : {0}", t(examen.titre))}
              className={petitNeutre}
              disabled={envoi}
              onClick={() => onRetirer(examen)}
              type="button"
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              {t("Retirer")}
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}
