"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { UserX } from "lucide-react";

import { fetchAbsencesEcole, justifierAbsences, type Absence } from "@/lib/api/appel";
import { fetchEtablissementsAdmin, type EtablissementAdmin } from "@/lib/api/ecole";
import { jourLong, maintenant } from "@/lib/classe/appel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const bouton =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";

const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

/** Absents du jour dans toute l'école, à justifier par la vie scolaire. */
export function AbsencesEcole() {
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[]>([]);
  useEffect(() => {
    let actif = true;
    // En cas d'échec, le profil de l'établissement affiche déjà l'erreur.
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEtablissements(liste))
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, []);
  return etablissements.map((e) => <AbsencesJour etablissement={e} key={e.id} />);
}

function AbsencesJour({ etablissement }: { etablissement: EtablissementAdmin }) {
  const t = useT();
  const id = useId();
  const [jour, setJour] = useState(() => maintenant().jour);
  const [absences, setAbsences] = useState<Absence[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const demande = useRef(0);

  const charger = useCallback(async () => {
    const numero = ++demande.current;
    setErreur(null);
    try {
      const lues = await fetchAbsencesEcole(etablissement.id, jour, jour);
      if (numero === demande.current) setAbsences(lues);
    } catch (cause) {
      if (numero === demande.current) setErreur(message(t, cause));
    }
  }, [etablissement.id, jour, t]);

  useEffect(() => {
    setAbsences(null);
    void charger();
    const compteur = demande;
    return () => {
      compteur.current++;
    };
  }, [charger]);

  // Une ligne par élève : une journée d'absence se justifie en une fois.
  const parEleve = new Map<string, Absence[]>();
  for (const a of absences ?? []) {
    parEleve.set(a.inscription_id, [...(parEleve.get(a.inscription_id) ?? []), a]);
  }

  return (
    <section aria-labelledby={`${id}-titre`} className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold" id={`${id}-titre`}>
            <UserX aria-hidden="true" className="shrink-0 h-4 w-4 text-indigo-600" />
            {t("Absences du {0}", jourLong(jour, t))}
          </h2>
          <p className="mt-1 text-sm text-slate-700">{etablissement.nom}</p>
        </div>
        <div className="flex w-full items-end gap-2 sm:w-auto">
          <div className="flex-1">
            <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={`${id}-jour`}>
              {t("Jour")}
            </label>
            <input
              className={champ}
              id={`${id}-jour`}
              max={maintenant().jour}
              onChange={(event) => event.target.value && setJour(event.target.value)}
              type="date"
              value={jour}
            />
          </div>
          <button className={bouton} onClick={() => void charger()} type="button">
            {t("Actualiser")}
          </button>
        </div>
      </div>
      {erreur ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {t(erreur)}</p>
      ) : !absences ? (
        <p className="mt-4 text-sm text-slate-600" role="status">
          {t("Chargement des absences…")}
        </p>
      ) : parEleve.size === 0 ? (
        <p className="mt-4 text-sm text-slate-700">
          {t("Aucun absent ni retard signalé. L’appel se fait dans l’onglet « Appel » de chaque classe.")}
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-slate-200 rounded-2xl bg-white px-4">
          {[...parEleve].map(([inscription, lignes]) => (
            <LigneEleve key={inscription} lignes={lignes} onChange={charger} />
          ))}
        </ul>
      )}
    </section>
  );
}

function LigneEleve({ lignes, onChange }: { lignes: Absence[]; onChange: () => Promise<void> }) {
  const t = useT();
  const id = useId();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [premiere] = lignes;
  const nom = [premiere.nom?.toUpperCase(), premiere.prenom].filter(Boolean).join(" ") || t("Élève");
  const restantes = lignes.filter((l) => !l.justifie);
  const justifie = restantes.length === 0;

  async function envoyer(cibles: Absence[], valeur: boolean, motif: string | null) {
    setEnvoi(true);
    setErreur(null);
    try {
      await justifierAbsences(cibles, valeur, motif);
      await onChange();
    } catch (cause) {
      setErreur(message(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <li className="grid gap-3 py-3 md:grid-cols-2 md:items-center">
      <div>
        <p className="text-sm font-semibold text-slate-900">
          {nom} <span className="font-normal text-slate-600">· {premiere.classe}</span>
        </p>
        <ul className="mt-0.5 text-sm text-slate-700">
          {lignes.map((l) => (
            <li key={l.appel_id}>
              <span className="tabular-nums">
                {l.heure_debut} – {l.heure_fin}
              </span>{" "}{t(l.matiere)}{t(" : ")}{l.statut === "absent" ? t("absent") : t("en retard")}{l.justifie ? t(", justifié{0}", l.motif ? ` (${l.motif})` : "") : ""}</li>
          ))}
        </ul>
      </div>
      <div>
        {justifie ? (
          <button
            aria-label={t("Retirer la justification de {0}", nom)}
            className={bouton}
            disabled={envoi}
            onClick={() => void envoyer(lignes, false, null)}
            type="button"
          >
            {t("Retirer la justification")}
          </button>
        ) : (
          <form
            aria-label={t("Justifier : {0}", nom)}
            className="flex flex-wrap items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const motif = String(new FormData(event.currentTarget).get("motif") ?? "").trim();
              void envoyer(restantes, true, motif || null);
            }}
          >
            <div className="min-w-40 flex-1">
              <label className="mb-1 block text-sm font-medium text-slate-700" htmlFor={id}>
                {t("Motif (facultatif)")}
              </label>
              <input className={champ} id={id} maxLength={200} name="motif" type="text" />
            </div>
            <button className={bouton} disabled={envoi} type="submit">
              {t("Justifier")}
            </button>
          </form>
        )}
        {erreur ? (
          <p className="mt-2 text-sm font-medium text-rose-800" role="alert">
            {t(erreur)}</p>
        ) : null}
      </div>
    </li>
  );
}
