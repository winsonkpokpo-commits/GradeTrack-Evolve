"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { UsersRound } from "lucide-react";

import { AdminRequestsPanel } from "@/components/school/admin-requests-panel";
import {
  changerFonctionMembre,
  fetchEquipeDirection,
  retirerMembre,
  type MembreDirection,
} from "@/lib/api/equipe-direction";
import { fetchEtablissementsAdmin, type EtablissementAdmin } from "@/lib/api/ecole";
import {
  FONCTIONS,
  fonctionDe,
  libelleFonction,
  type FonctionDirection,
} from "@/lib/ecole/direction";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

function nomComplet(membre: MembreDirection): string {
  return [membre.prenom, membre.nom].filter(Boolean).join(" ").trim() || membre.email || "Sans nom";
}

/** Équipe de direction de chaque établissement et, pour un directeur, demandes d'accès. */
export function EquipeDirection() {
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let actif = true;
    fetchEtablissementsAdmin()
      .then((liste) => actif && setEtablissements(liste))
      .catch((cause) => actif && setErreur(messageErreur(cause)));
    return () => {
      actif = false;
    };
  }, []);

  if (erreur) {
    return (
      <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
        {erreur}
      </p>
    );
  }
  if (!etablissements || etablissements.length === 0) return null;

  return (
    <div className="space-y-6">
      {etablissements.map((etablissement) => (
        <CarteEquipe key={etablissement.id} etablissement={etablissement} version={version} />
      ))}
      {etablissements.some((e) => fonctionDe(e) === "directeur") ? (
        <div className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-card">
          <AdminRequestsPanel onAccepte={() => setVersion((v) => v + 1)} />
        </div>
      ) : null}
    </div>
  );
}

function CarteEquipe({
  etablissement,
  version,
}: {
  etablissement: EtablissementAdmin;
  version: number;
}) {
  const [membres, setMembres] = useState<MembreDirection[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [aRetirer, setARetirer] = useState<MembreDirection | null>(null);
  const dialogue = useRef<HTMLDialogElement>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const id = `equipe-${etablissement.id}`;
  const directeur = fonctionDe(etablissement) === "directeur";

  const charger = useCallback(async () => {
    try {
      setMembres(await fetchEquipeDirection(etablissement.id));
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }, [etablissement.id]);

  useEffect(() => {
    void charger();
  }, [charger, version]);

  async function executer(action: () => Promise<void>, confirmation: string) {
    setEnvoi(true);
    setErreur(null);
    setAnnonce("");
    try {
      await action();
      setAnnonce(confirmation);
      await charger();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  function changer(event: FormEvent<HTMLFormElement>, membre: MembreDirection) {
    event.preventDefault();
    const fonction = new FormData(event.currentTarget).get("fonction") as FonctionDirection;
    if (fonction === membre.fonction) {
      setErreur(null);
      setAnnonce(`${nomComplet(membre)} a déjà cette fonction.`);
      return;
    }
    void executer(
      () => changerFonctionMembre(etablissement.id, membre.utilisateur_id, fonction),
      `${nomComplet(membre)} : ${libelleFonction(fonction)}.`,
    );
  }

  async function retirer() {
    if (!aRetirer) return;
    const membre = aRetirer;
    dialogue.current?.close();
    await executer(
      () => retirerMembre(etablissement.id, membre.utilisateur_id),
      `${nomComplet(membre)} ne fait plus partie de l’équipe.`,
    );
    // Le bouton utilisé a disparu avec la ligne.
    titre.current?.focus();
  }

  return (
    <section
      aria-labelledby={`${id}-titre`}
      className="space-y-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-indigo-600">
          <UsersRound aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2
            id={`${id}-titre`}
            ref={titre}
            tabIndex={-1}
            className="text-base font-semibold text-slate-900 focus:outline-none"
          >
            Équipe de direction de {etablissement.nom}
          </h2>
          {directeur ? (
            <p className="text-sm text-slate-600">
              Pour ajouter quelqu’un : la personne crée un compte « Administration
              d’établissement », cherche votre établissement et demande l’accès. Sa demande arrive
              ci-dessous.
            </p>
          ) : null}
        </div>
      </div>

      <details className="text-sm text-slate-700">
        <summary className="cursor-pointer py-1 font-semibold text-indigo-700">
          Que peut faire chaque fonction ?
        </summary>
        <dl className="mt-2 space-y-1.5">
          {FONCTIONS.map((f) => (
            <div key={f.valeur}>
              <dt className="inline font-semibold text-slate-900">{f.libelle} : </dt>
              <dd className="inline">{f.droits}</dd>
            </div>
          ))}
        </dl>
      </details>

      <p role="status" className={annonce ? "text-sm font-medium text-emerald-800" : "sr-only"}>
        {annonce}
      </p>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {erreur}
        </p>
      ) : null}

      {membres === null ? (
        erreur ? null : <p className="text-sm text-slate-600">Chargement de l’équipe…</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {membres.map((membre) => {
            const nom = nomComplet(membre);
            const champ = `${id}-${membre.utilisateur_id}`;
            const modifiable = directeur && !membre.est_moi && !membre.est_createur;
            return (
              <li key={membre.utilisateur_id} className="flex flex-wrap items-end justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">
                    {nom}
                    {membre.est_moi ? <span className="font-normal text-slate-600"> (vous)</span> : null}
                  </p>
                  {membre.email && membre.email !== nom ? (
                    <p className="break-all text-sm text-slate-600">{membre.email}</p>
                  ) : null}
                  {modifiable ? null : (
                    <p className="text-sm text-slate-700">
                      {libelleFonction(membre.fonction)}
                      {membre.est_createur ? ", a créé l’établissement" : ""}
                    </p>
                  )}
                </div>
                {modifiable ? (
                  <form onSubmit={(event) => changer(event, membre)} className="flex flex-wrap items-end gap-2">
                    <div>
                      <label htmlFor={champ} className="mb-1 block text-sm font-medium text-slate-700">
                        Fonction <span className="sr-only">de {nom}</span>
                      </label>
                      <select
                        // La valeur affichée suit celle enregistrée.
                        key={membre.fonction}
                        id={champ}
                        name="fonction"
                        defaultValue={membre.fonction}
                        className="min-h-11 rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
                      >
                        {FONCTIONS.map((f) => (
                          <option key={f.valeur} value={f.valeur}>
                            {f.libelle}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      disabled={envoi}
                      className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60"
                    >
                      Enregistrer{" "}
                      <span className="sr-only">la fonction de {nom}</span>
                    </button>
                    <button
                      type="button"
                      disabled={envoi}
                      onClick={() => {
                        setARetirer(membre);
                        dialogue.current?.showModal();
                      }}
                      className="min-h-11 rounded-xl px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                    >
                      Retirer{" "}
                      <span className="sr-only">{nom} de l’équipe</span>
                    </button>
                  </form>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <dialog
        ref={dialogue}
        aria-labelledby={`${id}-retrait`}
        onClose={() => setARetirer(null)}
        className="school-cancel-dialog m-auto max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      >
        <h2 id={`${id}-retrait`} className="text-lg font-bold">
          Retirer {aRetirer ? nomComplet(aRetirer) : "cette personne"} de l’équipe ?
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-700">
          Son accès à l’administration de {etablissement.nom} s’arrête tout de suite. Les classes et
          les notes ne changent pas. Pour revenir, il faudra une nouvelle demande.
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogue.current?.close()}
            className="min-h-11 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50"
          >
            Garder dans l’équipe
          </button>
          <button
            type="button"
            onClick={() => void retirer()}
            className="min-h-11 rounded-xl bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800"
          >
            Retirer de l’équipe
          </button>
        </div>
      </dialog>
    </section>
  );
}
