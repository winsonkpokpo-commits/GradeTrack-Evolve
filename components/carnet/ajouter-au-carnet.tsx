"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BookOpenText, Check, Plus } from "lucide-react";

import { styleMatiere } from "@/components/school/pastille-matiere";
import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { ajouterLien, creerCarnet, fetchCarnet, fetchCarnets, type Carnet } from "@/lib/api/carnets";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";
import type { Ressource } from "@/lib/api/ressources";
import { carnetsPour, codeDeMatiere, lienDeRessource, memeAdresse } from "@/lib/ressources/carnet";
import { LIBELLES_MATIERES } from "@/lib/ressources/referentiel";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const messageErreur = (t: Traducteur, cause: unknown) => (cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
const rangee =
  "flex min-h-14 w-full items-center gap-3 rounded-2xl p-2 pr-4 text-left font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60";

/** Choix du carnet qui reçoit une ressource. Monté à l'ouverture, retiré par `onFermer`. */
export function AjouterAuCarnet({ ressource, onFermer }: { ressource: Ressource; onFermer: () => void }) {
  const t = useT();
  const dialogue = useRef<HTMLDialogElement>(null);
  const [carnets, setCarnets] = useState<Carnet[] | null>(null);
  const [matieres, setMatieres] = useState<MatiereOption[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<{ carnet: Carnet; deja: boolean } | null>(null);

  useEffect(() => {
    if (!dialogue.current?.open) dialogue.current?.showModal();
    let actif = true;
    Promise.all([fetchCarnets(), fetchMatieres().catch(() => [])])
      .then(([liste, options]) => {
        if (!actif) return;
        setMatieres(options);
        setCarnets(liste);
      })
      .catch((cause: unknown) => {
        if (actif) setErreur(messageErreur(t, cause));
      });
    return () => {
      actif = false;
    };
  }, [t]);

  const matiere = matieres.find((m) => ressource.matieres.includes(codeDeMatiere(m.id, matieres) ?? ""));
  const titreNouveau = matiere?.nom ?? LIBELLES_MATIERES[ressource.matieres[0]] ?? t("Mes ressources");

  async function ajouter(existant: Carnet | null) {
    setErreur(null);
    setEnvoi(true);
    try {
      let carnet = existant;
      let deja = false;
      if (carnet) {
        const { sources } = await fetchCarnet(carnet.id);
        deja = sources.some((source) => memeAdresse(source.url, ressource.url));
      } else {
        const nouveau = await creerCarnet({ titre: titreNouveau, matiere_id: matiere?.id ?? null });
        // Si l'ajout échoue ensuite, le carnet créé est proposé : pas de doublon au second essai.
        setCarnets((actuels) => [nouveau, ...(actuels ?? [])]);
        carnet = nouveau;
      }
      if (!deja) await ajouterLien(carnet.id, lienDeRessource(ressource));
      setFait({ carnet, deja });
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <dialog
      aria-labelledby="titre-ajouter-au-carnet"
      className="modern-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl bg-white p-5 text-slate-900 sm:p-7"
      onClose={onFermer}
      ref={dialogue}
    >
      <h2 className="text-2xl font-bold" id="titre-ajouter-au-carnet">
        {fait ? t("C’est dans votre carnet") : t("Dans quel carnet ?")}
      </h2>
      <p className="mt-1 text-sm text-slate-700">{ressource.titre}</p>

      {erreur ? (
        <p className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
          {t(erreur)}</p>
      ) : null}

      {fait ? (
        <p className="mt-4 flex items-center gap-2 rounded-2xl bg-sauge p-4 font-semibold text-indigo-900" role="status">
          <Check aria-hidden="true" className="h-5 w-5 shrink-0" />
          {fait.deja ? t("Déjà dans « {0} »", fait.carnet.titre) : t("Ajoutée à « {0} »", fait.carnet.titre)}
        </p>
      ) : carnets ? (
        <ul className="mt-4 max-h-[50vh] space-y-2 overflow-y-auto p-1">
          {carnetsPour(ressource, carnets, matieres).map((carnet) => {
            const nom = matieres.find((m) => m.id === carnet.matiere_id)?.nom;
            const { icone: Icone, plein } = nom ? styleMatiere(nom) : { icone: BookOpenText, plein: "bg-indigo-700" };
            return (
              <li key={carnet.id}>
                <button className={`${rangee} bg-indigo-50 hover:bg-indigo-100`} disabled={envoi} onClick={() => void ajouter(carnet)} type="button">
                  <span aria-hidden="true" className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl text-white ${plein}`}>
                    <Icone className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 break-words">{carnet.titre}</span>
                </button>
              </li>
            );
          })}
          <li>
            <button className={`${rangee} bg-sable text-indigo-900 hover:bg-sauge`} disabled={envoi} onClick={() => void ajouter(null)} type="button">
              <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white">
                <Plus className="h-5 w-5" />
              </span>
              <span className="min-w-0 break-words">{t("Nouveau carnet « {0} »", titreNouveau)}</span>
            </button>
          </li>
        </ul>
      ) : erreur ? null : (
        <p className="mt-4 text-sm font-medium text-slate-700" role="status">
          {t("Chargement de vos carnets…")}
        </p>
      )}

      <div className="mt-5 flex flex-wrap justify-end gap-3">
        <button className={boutonNeutre} onClick={() => dialogue.current?.close()} type="button">
          {fait ? t("Fermer") : t("Annuler")}
        </button>
        {fait ? (
          <Link className={boutonPrincipal} href={`/dashboard/carnets/${fait.carnet.id}`}>
            {t("Ouvrir le carnet")}
          </Link>
        ) : null}
      </div>
    </dialog>
  );
}
