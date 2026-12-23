"use client";

import { useEffect, useState } from "react";
import { Camera, IdCard, Trash2 } from "lucide-react";

import { ChoixImage } from "@/components/school/choix-image";
import type { EleveClasse } from "@/lib/api/ecole";
import {
  enregistrerMatricule,
  enregistrerPhoto,
  fetchFichesClasse,
  type FicheEleve,
  type FichesClasse,
} from "@/lib/api/fiches";

const message = (cause: unknown) => (cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.");
const nomFiche = (f: FicheEleve) => [f.nom?.toUpperCase(), f.prenom].filter(Boolean).join(" ") || "Élève";
const initiales = (f: FicheEleve) => `${f.prenom?.[0] ?? ""}${f.nom?.[0] ?? ""}`.toUpperCase() || "?";

/** Trombinoscope : photo et matricule repris sur les bulletins. À monter avec `key={classeId}`. */
export function FichesElevesPanel({
  classeId,
  eleves,
  lectureSeule = false,
}: {
  classeId: string;
  eleves: EleveClasse[];
  lectureSeule?: boolean;
}) {
  const [ouvert, setOuvert] = useState(false);
  const [fiches, setFiches] = useState<FichesClasse | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");

  // Les photos pèsent : elles ne se chargent qu'à l'ouverture.
  useEffect(() => {
    if (!ouvert) return;
    let actif = true;
    fetchFichesClasse(classeId)
      .then((lues) => {
        if (!actif) return;
        setFiches(lues);
        setErreur(null);
      })
      .catch((cause: unknown) => actif && setErreur(message(cause)));
    return () => {
      actif = false;
    };
  }, [classeId, eleves, ouvert]);

  if (eleves.length === 0) return null;

  function modifier(inscriptionId: string, plus: Partial<FicheEleve>, texte: string) {
    setFiches(
      (avant) =>
        avant && {
          ...avant,
          eleves: avant.eleves.map((f) => (f.inscription_id === inscriptionId ? { ...f, ...plus } : f)),
        },
    );
    setErreur(null);
    setAnnonce(texte);
  }

  const modifiable = Boolean(fiches?.peut_gerer) && !lectureSeule;
  const presents = fiches?.eleves.filter((f) => f.actif) ?? [];
  return (
    <details
      className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card"
      onToggle={(event) => setOuvert(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold text-slate-900">
        <IdCard aria-hidden="true" className="ml-1 mr-2 inline h-5 w-5 text-indigo-700" />
        Photos et matricules
        <span className="mt-1 block text-sm font-normal text-slate-600">Ils figurent sur les bulletins.</span>
      </summary>
      <p aria-live="polite" className="sr-only">
        {annonce}
      </p>
      {erreur ? (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
          {erreur}
        </p>
      ) : null}
      {!fiches && !erreur ? <p className="mt-4 text-sm text-slate-600">Chargement des fiches…</p> : null}
      {modifiable ? (
        <p className="mt-4 text-sm text-slate-700">
          Touchez une photo pour la changer. Les matricules s’importent aussi avec la liste Excel de la classe.
        </p>
      ) : null}
      <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {presents.map((fiche) => (
          <Fiche
            fiche={fiche}
            key={fiche.inscription_id}
            modifiable={modifiable}
            onErreur={setErreur}
            onMatricule={async (matricule) => {
              await enregistrerMatricule(classeId, fiche.inscription_id, matricule);
              modifier(fiche.inscription_id, { matricule: matricule.trim() || null }, `Matricule de ${nomFiche(fiche)} enregistré.`);
            }}
            onPhoto={async (photo) => {
              await enregistrerPhoto(classeId, fiche.inscription_id, photo);
              modifier(fiche.inscription_id, { photo }, `Photo de ${nomFiche(fiche)} ${photo ? "enregistrée" : "retirée"}.`);
            }}
          />
        ))}
      </ul>
    </details>
  );
}

function Fiche({
  fiche,
  modifiable,
  onPhoto,
  onMatricule,
  onErreur,
}: {
  fiche: FicheEleve;
  modifiable: boolean;
  onPhoto: (photo: string | null) => Promise<void>;
  onMatricule: (matricule: string) => Promise<void>;
  onErreur: (message: string) => void;
}) {
  const [saisie, setSaisie] = useState(fiche.matricule ?? "");
  const [invalide, setInvalide] = useState(false);
  const nom = nomFiche(fiche);

  async function enregistrer() {
    if (saisie.trim() === (fiche.matricule ?? "")) {
      setInvalide(false);
      return;
    }
    try {
      await onMatricule(saisie);
      setInvalide(false);
    } catch (cause) {
      setInvalide(true);
      onErreur(`${nom} : ${message(cause)}`);
    }
  }

  const image = fiche.photo ? (
    // eslint-disable-next-line @next/next/no-img-element -- petite image déjà réduite, dans la réponse
    <img alt="" className="h-full w-full object-cover" height={300} src={fiche.photo} width={240} />
  ) : (
    <span aria-hidden="true" className="grid h-full w-full place-items-center text-2xl font-bold text-indigo-300">
      {initiales(fiche)}
    </span>
  );
  const cadre = "relative block aspect-[4/5] w-full overflow-hidden rounded-xl bg-indigo-50";
  return (
    <li className="flex min-w-0 flex-col gap-2 rounded-2xl border border-slate-200 p-2.5">
      <div className="relative">
        {modifiable ? (
          <ChoixImage
            className={`${cadre} hover:brightness-95`}
            forme="photo"
            label={`${fiche.photo ? "Changer" : "Ajouter"} la photo de ${nom}`}
            onErreur={onErreur}
            onImage={onPhoto}
          >
            {image}
            <span
              aria-hidden="true"
              className="absolute bottom-1.5 right-1.5 grid h-9 w-9 place-items-center rounded-full bg-indigo-600 text-white shadow"
            >
              <Camera className="h-4 w-4" />
            </span>
          </ChoixImage>
        ) : (
          <div className={cadre}>{image}</div>
        )}
        {modifiable && fiche.photo ? (
          <button
            aria-label={`Retirer la photo de ${nom}`}
            className="absolute bottom-1.5 left-1.5 grid h-9 w-9 place-items-center rounded-full border border-slate-300 bg-white text-red-700 shadow hover:bg-red-50"
            onClick={() => void onPhoto(null).catch((cause: unknown) => onErreur(message(cause)))}
            type="button"
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <p className="break-words text-sm font-semibold leading-tight text-slate-900">{nom}</p>
      {modifiable ? (
        <label className="mt-auto block text-xs font-medium text-slate-600">
          Matricule<span className="sr-only"> de {nom}</span>
          <input
            aria-invalid={invalide || undefined}
            autoComplete="off"
            className={`mt-1 min-h-10 w-full rounded-lg border bg-white px-2 py-1 text-base text-slate-900 ${invalide ? "border-red-600" : "border-slate-400"}`}
            maxLength={30}
            onBlur={() => void enregistrer()}
            onChange={(event) => setSaisie(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            value={saisie}
          />
        </label>
      ) : (
        <p className="text-xs text-slate-600">{fiche.matricule ? `Matricule ${fiche.matricule}` : "Sans matricule"}</p>
      )}
    </li>
  );
}
