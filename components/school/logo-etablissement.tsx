"use client";

import { useEffect, useState } from "react";
import { Building2, ImagePlus } from "lucide-react";

import { ChoixImage } from "@/components/school/choix-image";
import { boutonAction, boutonNeutre } from "@/components/ui/boutons";
import { enregistrerLogo, fetchLogo } from "@/lib/api/fiches";
import { useT } from "@/lib/langue/contexte";

/** Logo de l'école, repris en tête des bulletins. */
export function LogoEtablissement({
  etablissementId,
  nom,
  modifiable,
}: {
  etablissementId: string;
  nom: string;
  modifiable: boolean;
}) {
  const t = useT();
  // undefined : pas encore lu, ou illisible. On ne propose alors rien.
  const [logo, setLogo] = useState<string | null | undefined>(undefined);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");

  useEffect(() => {
    let actif = true;
    fetchLogo(etablissementId)
      .then(({ image }) => actif && setLogo(image))
      .catch(() => actif && setErreur(t("Le logo n’a pas pu être chargé.")));
    return () => {
      actif = false;
    };
  }, [etablissementId, t]);

  async function changer(image: string | null) {
    await enregistrerLogo(etablissementId, image);
    setLogo(image);
    setErreur(null);
    setAnnonce(image ? t("Logo enregistré.") : t("Logo retiré."));
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
      <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-slate-200 bg-white text-slate-400">
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- petite image déjà réduite, dans la réponse
          <img alt={t("Logo de {0}", nom)} className="h-full w-full object-contain p-1" height={64} src={logo} width={64} />
        ) : (
          <Building2 aria-hidden="true" className="h-7 w-7" />
        )}
      </span>
      <div className="min-w-0 flex-1 basis-40">
        <p className="text-sm font-semibold text-slate-900">{t("Logo de l’école")}</p>
        <p className="text-sm text-slate-600">{t("En tête de tous les bulletins.")}</p>
        <p aria-live="polite" className="sr-only">
          {t(annonce)}</p>
        {erreur ? (
          <p className="text-sm text-red-800" role="alert">
            {t(erreur)}</p>
        ) : null}
      </div>
      {modifiable && logo !== undefined ? (
        <div className="flex flex-wrap gap-2">
          <ChoixImage
            className={boutonAction}
            forme="logo"
            label={t("{0} le logo de {1}", logo ? t("Changer") : t("Ajouter"), nom)}
            onErreur={setErreur}
            onImage={changer}
          >
            <ImagePlus aria-hidden="true" className="h-4 w-4" />
            <span aria-hidden="true">{logo ? t("Changer") : t("Ajouter le logo")}</span>
          </ChoixImage>
          {logo ? (
            <button
              className={boutonNeutre}
              onClick={() => void changer(null).catch((cause: unknown) => setErreur(cause instanceof Error ? cause.message : t("Le logo n’a pas pu être retiré.")))}
              type="button"
            >
              {t("Retirer")}<span className="sr-only">{" "}{t("le logo de {0}", nom)}</span>
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
