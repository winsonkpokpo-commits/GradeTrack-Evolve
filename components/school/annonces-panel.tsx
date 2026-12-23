"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Megaphone } from "lucide-react";

import { fetchAnnonces, publierAnnonce, supprimerAnnonce, type AnnoncesEcole } from "@/lib/api/cahier";
import { quand } from "@/lib/suivi/nouveautes";

const champ = "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900";
const principal =
  "min-h-11 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60";
const secondaire =
  "min-h-11 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-rose-800 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";
const VISIBLES = 3;

const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.";

/** Annonces de l'école : la direction publie, les professeurs lisent, les familles les ont dans leur fil. */
export function AnnoncesPanel() {
  const [ecoles, setEcoles] = useState<AnnoncesEcole[]>([]);
  const [erreur, setErreur] = useState(false);
  const charger = useCallback(async () => setEcoles(await fetchAnnonces()), []);

  useEffect(() => {
    charger().catch(() => setErreur(true));
  }, [charger]);

  if (erreur) {
    return (
      <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950" role="alert">
        Les annonces n’ont pas pu être chargées. Actualisez la page dans un instant.
      </p>
    );
  }
  return ecoles
    .filter((e) => e.peut_publier || e.annonces.length > 0)
    .map((e) => <Ecole ecole={e} key={e.etablissement_id} onChange={charger} />);
}

function Ecole({ ecole, onChange }: { ecole: AnnoncesEcole; onChange: () => Promise<void> }) {
  const id = useId();
  const [envoi, setEnvoi] = useState(false);
  const [statut, setStatut] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function agir(action: () => Promise<unknown>, texte: string): Promise<boolean> {
    setEnvoi(true);
    setErreur(null);
    setStatut(null);
    try {
      await action();
      setStatut(texte);
      await onChange();
      return true;
    } catch (cause) {
      setErreur(message(cause));
      return false;
    } finally {
      setEnvoi(false);
    }
  }

  async function publier(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formulaire = event.currentTarget;
    const f = new FormData(formulaire);
    // « classe:… », « niveau:… » ou vide pour toute l'école.
    const cible = String(f.get("cible"));
    const valeur = cible.slice(cible.indexOf(":") + 1);
    const reussi = await agir(
      () =>
        publierAnnonce(ecole.etablissement_id, {
          classe_id: cible.startsWith("classe:") ? valeur : null,
          niveau: cible.startsWith("niveau:") ? valeur : null,
          titre: String(f.get("titre")).trim(),
          message: String(f.get("message")).trim(),
        }),
      "Annonce publiée : les élèves et leurs parents la voient dans leurs nouveautés.",
    );
    if (reussi) formulaire.reset();
  }

  const ligne = (a: AnnoncesEcole["annonces"][number]) => (
    <li className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm" key={a.id}>
      <div className="min-w-0 flex-1 basis-60">
        <p className="font-semibold text-slate-900">{a.titre}</p>
        <p className="whitespace-pre-line break-words text-slate-700">{a.message}</p>
        <p className="mt-1 text-slate-600">
          {a.classe ?? (a.niveau ? `Toutes les ${a.niveau}` : "Toute l’école")}, {quand(a.le)}
        </p>
      </div>
      {ecole.peut_publier ? (
        <button
          aria-label={`Retirer l’annonce ${a.titre}`}
          className={secondaire}
          disabled={envoi}
          onClick={() => {
            if (window.confirm(`Retirer « ${a.titre} » ? Les familles ne la verront plus.`)) {
              void agir(() => supprimerAnnonce(a.id), "Annonce retirée.");
            }
          }}
          type="button"
        >
          Retirer
        </button>
      ) : null}
    </li>
  );

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        <Megaphone aria-hidden="true" className="h-5 w-5 text-indigo-600" />
        Annonces, {ecole.etablissement}
      </h2>
      <p className="mt-2 text-sm font-medium text-emerald-800 empty:hidden" role="status">
        {statut}
      </p>
      {erreur ? (
        <p className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {erreur}
        </p>
      ) : null}
      {ecole.annonces.length ? (
        <ul className="mt-1 divide-y divide-slate-100">{ecole.annonces.slice(0, VISIBLES).map(ligne)}</ul>
      ) : (
        <p className="mt-1 text-sm text-slate-700">Aucune annonce pour l’instant.</p>
      )}
      {ecole.annonces.length > VISIBLES ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-slate-900">
            Voir les {ecole.annonces.length - VISIBLES} plus anciennes
          </summary>
          <ul className="divide-y divide-slate-100">{ecole.annonces.slice(VISIBLES).map(ligne)}</ul>
        </details>
      ) : null}
      {ecole.peut_publier ? (
        <details className="mt-3 rounded-xl border border-slate-200 p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">Écrire une annonce</summary>
          <form className="mt-3 grid gap-4 sm:grid-cols-2" onSubmit={(event) => void publier(event)}>
            <div>
              <label className={etiquette} htmlFor={`${id}-cible`}>
                Pour qui
              </label>
              <select className={champ} id={`${id}-cible`} name="cible">
                <option value="">Toute l’école</option>
                {ecole.niveaux.length ? (
                  <optgroup label="Un niveau">
                    {ecole.niveaux.map((n) => (
                      <option key={n} value={`niveau:${n}`}>
                        Toutes les {n}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {ecole.classes.length ? (
                  <optgroup label="Une classe">
                    {ecole.classes.map((c) => (
                      <option key={c.id} value={`classe:${c.id}`}>
                        {c.nom}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            </div>
            <div>
              <label className={etiquette} htmlFor={`${id}-titre`}>
                Titre
              </label>
              <input className={champ} id={`${id}-titre`} maxLength={120} name="titre" required />
            </div>
            <div className="sm:col-span-2">
              <label className={etiquette} htmlFor={`${id}-message`}>
                Message
              </label>
              <textarea
                className={`${champ} max-h-96 min-h-24 [field-sizing:content]`}
                id={`${id}-message`}
                maxLength={2000}
                name="message"
                required
              />
            </div>
            <div className="sm:col-span-2">
              <button className={principal} disabled={envoi} type="submit">
                Publier l’annonce
              </button>
            </div>
          </form>
        </details>
      ) : null}
    </section>
  );
}
