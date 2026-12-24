"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Plus } from "lucide-react";

import { CoursPrets } from "@/components/carnet/cours-prets";
import { styleMatiere } from "@/components/school/pastille-matiere";

import { boutonErreur } from "@/components/ui/boutons";
import { fetchMonCahier, type DocumentFamille } from "@/lib/api/cahier";
import { creerCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

/** Couverture à la photo (ou à la couleur) de la matière, comme les cahiers de l'accueil. */
function CarteCarnet({ carnet, matiere }: { carnet: Carnet; matiere: string }) {
  const t = useT();
  const { icone: Icone, plein, photo } = styleMatiere(matiere);
  return (
    <Link
      className="group block h-full overflow-hidden rounded-3xl bg-indigo-50 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      href={`/dashboard/carnets/${carnet.id}`}
    >
      <span className={`relative grid h-32 place-items-center ${plein}`}>
        {photo ? (
          <Image alt="" className="object-cover" fill sizes="(min-width: 1280px) 25rem, (min-width: 768px) 50vw, 100vw" src={`/photos/${photo}.webp`} />
        ) : (
          <Icone aria-hidden="true" className="h-12 w-12 text-white" />
        )}
      </span>
      <span className="block p-5">
        <span className="block break-words font-titre text-xl font-bold">{carnet.titre}</span>
        <span className="mt-1 block text-slate-700">
          {t("{0}{1} source{2}", matiere ? `${matiere}, ` : "", carnet.nb_sources, carnet.nb_sources > 1 ? "s" : "")}
        </span>
      </span>
    </Link>
  );
}

export function CarnetsList() {
  const t = useT();
  const [carnets, setCarnets] = useState<Carnet[]>([]);
  const [documents, setDocuments] = useState<DocumentFamille[]>([]);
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
      // Ensemble, pour que la page ne bouge pas ; sans école ou en panne, les carnets s'affichent quand même.
      const [lus, cahier] = await Promise.all([fetchCarnets(), fetchMonCahier().catch(() => null)]);
      setCarnets(lus);
      setDocuments(cahier?.documents ?? []);
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setChargement(false);
    }
  }, [t]);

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
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="space-y-6">
      {erreur ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900" role="alert">
          <p>{t(erreur)}</p>
          <button className={`mt-3 ${boutonErreur}`} onClick={() => void charger()} type="button">
            {t("Réessayer")}
          </button>
        </div>
      ) : null}

      {chargement ? null : <CoursPrets documents={documents} />}

      {chargement ? (
        <p className="text-sm font-medium text-slate-700" role="status">
          {t("Chargement des carnets…")}
        </p>
      ) : carnets.length === 0 && !erreur ? (
        <p className="rounded-3xl bg-sauge p-6 text-lg font-semibold">
          {t("Vous n’avez pas encore de carnet. Créez-en un pour y déposer votre premier cours.")}
        </p>
      ) : (
        <ul aria-label={t("Mes carnets")} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {carnets.map((carnet) => (
            <li key={carnet.id}>
              <CarteCarnet carnet={carnet} matiere={nomsMatieres.get(carnet.matiere_id ?? "") ?? ""} />
            </li>
          ))}
        </ul>
      )}

      <form
        aria-labelledby="titre-nouveau-carnet"
        className="rounded-3xl bg-indigo-50 p-5 sm:p-7"
        onSubmit={(event) => void creer(event)}
      >
        <h2 className="text-2xl font-bold" id="titre-nouveau-carnet">
          {t("Nouveau carnet")}
        </h2>
        <p className="mt-0.5 text-sm text-slate-700">
          {t("Un carnet par chapitre. Déposez-y votre cours : les fiches et le quiz se préparent tout seuls.")}
        </p>
        <div className="mt-4 grid gap-3.5 sm:grid-cols-[1fr_14rem_auto]">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700">
            <span>{t("Titre du carnet")}</span>
            <input
              className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              maxLength={120}
              aria-describedby={titreManquant ? "titre-carnet-manquant" : undefined}
              aria-invalid={titreManquant}
              ref={champTitre}
              onChange={(event) => {
                setTitre(event.target.value);
                if (event.target.value.trim()) setTitreManquant(false);
              }}
              placeholder={t("Exemple : l’électricité")}
              value={titre}
            />
            {titreManquant ? (
              <span className="font-normal text-red-700" id="titre-carnet-manquant">
                {t("Erreur : écrivez d’abord un titre pour le carnet.")}
              </span>
            ) : null}
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold text-slate-700">
            <span>{t("Matière (facultatif)")}</span>
            <select
              className="min-h-10 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
              onChange={(event) => setMatiereId(event.target.value)}
              value={matiereId}
            >
              <option value="">{t("Aucune")}</option>
              {matieres.map((matiere) => (
                <option key={matiere.id} value={matiere.id}>
                  {t(matiere.nom)}
                </option>
              ))}
            </select>
          </label>
          <div className="flex items-end">
            <button
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-900 px-5 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-60"
              disabled={envoi}
              type="submit"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("Créer le carnet")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
