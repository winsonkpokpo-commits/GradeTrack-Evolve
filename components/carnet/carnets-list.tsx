"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { NotebookPen, Plus } from "lucide-react";

import { boutonErreur } from "@/components/ui/boutons";
import { creerCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : "Une erreur inattendue est survenue.";
}

export function CarnetsList() {
  const [carnets, setCarnets] = useState<Carnet[]>([]);
  const [matieres, setMatieres] = useState<MatiereOption[]>([]);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [titre, setTitre] = useState("");
  const [matiereId, setMatiereId] = useState("");
  const [titreManquant, setTitreManquant] = useState(false);
  const champTitre = useRef<HTMLInputElement>(null);
  const [envoi, setEnvoi] = useState(false);

  const charger = useCallback(async () => {
    setErreur(null);
    setChargement(true);
    try {
      setCarnets(await fetchCarnets());
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void charger();
    // La liste des matières est facultative : sans elle, le carnet reste créable.
    fetchMatieres()
      .then(setMatieres)
      .catch(() => setMatieres([]));
  }, [charger]);

  const nomsMatieres = new Map(matieres.map((m) => [m.id, m.nom]));

  async function creer(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!titre.trim()) {
      setTitreManquant(true);
      // Le focus sur le champ fait lire l'erreur, liée par aria-describedby.
      champTitre.current?.focus();
      return;
    }
    setTitreManquant(false);
    setEnvoi(true);
    setErreur(null);
    try {
      const carnet = await creerCarnet({ titre: titre.trim(), matiere_id: matiereId || null });
      setCarnets((actuels) => [carnet, ...actuels]);
      setTitre("");
      setMatiereId("");
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        aria-labelledby="titre-nouveau-carnet"
        className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
        onSubmit={(event) => void creer(event)}
      >
        <h2 className="text-base font-semibold text-slate-900" id="titre-nouveau-carnet">
          Nouveau carnet
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Un carnet par chapitre ou par matière : vous y rangez vos cours, liens et PDF,
          puis vous cherchez dedans.
        </p>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-[1fr_14rem_auto]">
          <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-slate-700">
            <span>Titre du carnet</span>
            <input
              className="min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              maxLength={120}
              aria-describedby={titreManquant ? "titre-carnet-manquant" : undefined}
              aria-invalid={titreManquant}
              ref={champTitre}
              onChange={(event) => {
                setTitre(event.target.value);
                if (event.target.value.trim()) setTitreManquant(false);
              }}
              placeholder="Exemple : PCT — électricité"
              value={titre}
            />
            {titreManquant ? (
              <span className="font-normal text-red-700" id="titre-carnet-manquant">
                Erreur : écrivez d’abord un titre pour le carnet.
              </span>
            ) : null}
          </label>
          <label className="grid min-w-0 gap-1.5 text-xs font-semibold text-slate-700">
            <span>Matière (facultatif)</span>
            <select
              className="min-h-10 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              onChange={(event) => setMatiereId(event.target.value)}
              value={matiereId}
            >
              <option value="">Aucune</option>
              {matieres.map((matiere) => (
                <option key={matiere.id} value={matiere.id}>
                  {matiere.nom}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-700 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-800 disabled:opacity-60"
              disabled={envoi}
              type="submit"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Créer le carnet
            </button>
          </div>
        </div>
      </form>

      {erreur ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
          <p>{erreur}</p>
          <button className={`mt-3 ${boutonErreur}`} onClick={() => void charger()} type="button">
            Réessayer
          </button>
        </div>
      ) : null}

      {chargement ? (
        <p className="text-sm font-medium text-slate-500" role="status">
          Chargement des carnets…
        </p>
      ) : carnets.length === 0 && !erreur ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
          Vous n’avez pas encore de carnet. Créez-en un pour y déposer votre premier cours.
        </p>
      ) : (
        <ul aria-label="Mes carnets" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {carnets.map((carnet) => (
            <li key={carnet.id}>
              <Link
                className="flex h-full flex-col gap-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card transition hover:border-indigo-200 hover:shadow-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
                href={`/dashboard/carnets/${carnet.id}`}
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 ring-1 ring-indigo-100">
                  <NotebookPen className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="text-base font-bold text-slate-900">{carnet.titre}</span>
                <span className="text-xs text-slate-500">
                  {carnet.nb_sources} source{carnet.nb_sources > 1 ? "s" : ""}
                  {carnet.matiere_id && nomsMatieres.get(carnet.matiere_id)
                    ? ` · ${nomsMatieres.get(carnet.matiere_id)}`
                    : ""}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
