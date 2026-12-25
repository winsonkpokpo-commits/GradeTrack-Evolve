"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Images, RotateCcw, ScanText, Trash2 } from "lucide-react";

import { boutonNeutre, boutonPrincipal, petitNeutre } from "@/components/ui/boutons";
import { preparerPhoto } from "@/lib/documents/photo";
import { useT } from "@/lib/langue/contexte";

export const PHOTOS_MAX = 5;

export type PagePhoto = {
  cle: number;
  fichier: File;
  apercu: string;
  etat: "lecture" | "lue" | "erreur";
  titre: string;
  texte: string;
  erreur: string | null;
};

export function texteDesPages(pages: PagePhoto[]): string {
  return pages.map((p) => p.texte.trim()).join("\n\n");
}

/** Une page sans texte manquerait au cours sans que la personne le voie. */
export function photosPretes(pages: PagePhoto[]): boolean {
  return pages.length > 0 && pages.every((p) => p.etat !== "lecture" && p.texte.trim());
}

/** Les pages photographiées d'un cours. Tout reste dans la page ouverte : rien n'est gardé. */
export function usePhotosCours(lirePage: (photo: Blob) => Promise<{ titre: string; texte: string }>) {
  const t = useT();
  const lecteur = useRef(lirePage);
  useEffect(() => {
    lecteur.current = lirePage;
  });
  const [pages, setPages] = useState<PagePhoto[]>([]);
  const [avis, setAvis] = useState<string | null>(null);
  const prochaine = useRef(0);
  const apercus = useRef(new Set<string>());

  useEffect(() => {
    const ouverts = apercus.current;
    return () => ouverts.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const changer = useCallback((cle: number, partie: Partial<PagePhoto>) => {
    setPages((actuelles) => actuelles.map((p) => (p.cle === cle ? { ...p, ...partie } : p)));
  }, []);

  const lire = useCallback(
    async (liste: { cle: number; fichier: File }[]) => {
      const envois: Promise<void>[] = [];
      for (const { cle, fichier } of liste) {
        const echec = (cause: unknown) =>
          changer(cle, {
            etat: "erreur",
            erreur: cause instanceof Error ? cause.message : t("Cette photo n’a pas pu être lue."),
          });
        try {
          // Une photo à la fois en mémoire ; les lectures, elles, avancent ensemble.
          const jpeg = await preparerPhoto(fichier);
          envois.push(
            lecteur.current(jpeg).then(
              ({ titre, texte }) => changer(cle, { etat: "lue", titre, texte, erreur: null }),
              echec,
            ),
          );
        } catch (cause) {
          echec(cause);
        }
      }
      await Promise.all(envois);
    }, [changer, t],
  );

  function ajouter(fichiers: File[]) {
    const place = PHOTOS_MAX - pages.length;
    setAvis(
      fichiers.length > place
        ? t("{0} photos au plus par cours. Ajoutez les suivantes dans un deuxième cours.", PHOTOS_MAX)
        : null,
    );
    const nouvelles = fichiers.slice(0, place).map((fichier): PagePhoto => {
      const apercu = URL.createObjectURL(fichier);
      apercus.current.add(apercu);
      return { cle: prochaine.current++, fichier, apercu, etat: "lecture", titre: "", texte: "", erreur: null };
    });
    setPages((actuelles) => [...actuelles, ...nouvelles]);
    void lire(nouvelles);
  }

  function relire(page: PagePhoto) {
    changer(page.cle, { etat: "lecture", erreur: null });
    void lire([page]);
  }

  function oublier(retirees: PagePhoto[]) {
    for (const { apercu } of retirees) {
      URL.revokeObjectURL(apercu);
      apercus.current.delete(apercu);
    }
    setAvis(null);
    setPages((actuelles) => actuelles.filter((p) => !retirees.includes(p)));
  }

  return {
    pages,
    avis,
    ajouter,
    relire,
    ecrire: (page: PagePhoto, texte: string) => changer(page.cle, { texte }),
    retirer: (page: PagePhoto) => oublier([page]),
    vider: () => oublier(pages),
  };
}

function Page({
  page,
  numero,
  relire,
  ecrire,
  retirer,
}: { page: PagePhoto; numero: number } & Pick<ReturnType<typeof usePhotosCours>, "relire" | "ecrire" | "retirer">) {
  const t = useT();
  const douteux = page.texte.split("[?]").length - 1;
  return (
    <li className="grid gap-3 rounded-2xl bg-white p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <a href={page.apercu} target="_blank" rel="noreferrer" className="self-start overflow-hidden rounded-xl">
        {/* eslint-disable-next-line @next/next/no-img-element -- image locale, jamais envoyée au site */}
        <img alt={t("Votre photo, page {0}, à agrandir", numero)} className="max-h-80 w-full bg-indigo-50 object-contain" src={page.apercu} />
      </a>
      <div className="flex min-w-0 flex-col gap-2">
        {page.etat === "lecture" ? (
          <p className="flex flex-1 items-center gap-2 font-semibold" role="status">
            <ScanText aria-hidden="true" className="h-5 w-5 shrink-0 motion-safe:animate-pulse" />
            {t("Lecture de la page {0}…", numero)}
          </p>
        ) : (
          <>
            {page.erreur ? (
              <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900" role="alert">
                {t(page.erreur)}</p>
            ) : null}
            {douteux > 0 ? (
              <p className="self-start rounded-lg bg-sable px-2.5 py-1 text-sm font-semibold">
                {douteux > 1 ? t("{0} passages à vérifier, marqués [?]", douteux) : t("1 passage à vérifier, marqué [?]")}
              </p>
            ) : null}
            <label className="flex flex-1 flex-col gap-1.5 text-sm font-semibold text-slate-700">
              <span>{t("Texte de la page {0}", numero)}</span>
              <textarea
                className="max-h-[32rem] min-h-48 w-full flex-1 rounded-xl [field-sizing:content] border border-slate-400 bg-white px-3 py-2 text-base font-normal text-slate-900 placeholder:text-slate-600 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
                maxLength={50000}
                onChange={(event) => ecrire(page, event.target.value)}
                placeholder={t("Relisez la photo, ou écrivez le texte ici.")}
                value={page.texte}
              />
            </label>
          </>
        )}
        <div className="flex flex-wrap gap-2">
          {page.etat === "erreur" ? (
            <button aria-label={t("Relire la page {0}", numero)} className={petitNeutre} onClick={() => relire(page)} type="button">
              <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
              {t("Relire")}
            </button>
          ) : null}
          {page.etat === "lecture" ? null : (
            <button aria-label={t("Retirer la page {0}", numero)} className={petitNeutre} onClick={() => retirer(page)} type="button">
              <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
              {t("Retirer")}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

export function PhotosCours({
  pages,
  avis,
  ajouter,
  relire,
  ecrire,
  retirer,
  quota,
  consigne,
  relecture,
  oubli,
}: Omit<ReturnType<typeof usePhotosCours>, "vider"> & {
  quota: string;
  /** Remplacent les textes d'un cours, avant puis après la première photo. */
  consigne?: string;
  relecture?: string;
  /** Ce que deviennent la photo et son texte. */
  oubli?: string;
}) {
  const t = useT();
  const appareil = useRef<HTMLInputElement>(null);
  const galerie = useRef<HTMLInputElement>(null);
  const plein = pages.length >= PHOTOS_MAX;

  function choisir(event: React.ChangeEvent<HTMLInputElement>) {
    const fichiers = [...(event.target.files ?? [])];
    // Permet de reprendre la même photo juste après l'avoir retirée.
    event.target.value = "";
    if (fichiers.length) ajouter(fichiers);
  }

  return (
    <div className="space-y-3">
      <p className="max-w-prose text-pretty text-slate-800">
        {pages.length === 0
          ? consigne ?? t("Photographiez le cours, une page à la fois, à plat et bien éclairé. GradeTrack recopie le texte.")
          : relecture ?? t("Comparez avec votre photo et corrigez si besoin : vos fiches viendront de ce texte.")}
      </p>
      {pages.length ? (
        <ul className="space-y-3">
          {pages.map((page, index) => (
            <Page ecrire={ecrire} key={page.cle} numero={index + 1} page={page} relire={relire} retirer={retirer} />
          ))}
        </ul>
      ) : null}
      {avis ? (
        <p className="rounded-xl bg-sable p-3 text-sm font-medium" role="status">
          {t(avis)}</p>
      ) : null}
      <input accept="image/*" aria-label={t("Prendre une photo")} capture="environment" hidden onChange={choisir} ref={appareil} type="file" />
      <input accept="image/*" aria-label={t("Choisir des photos")} hidden multiple onChange={choisir} ref={galerie} type="file" />
      {plein ? null : (
        <div className="flex flex-wrap gap-2">
          {/* Sur ordinateur, « prendre une photo » n'ouvrirait que les fichiers. */}
          <button
            className={`${pages.length ? boutonNeutre : boutonPrincipal} [@media(pointer:fine)]:hidden`}
            onClick={() => appareil.current?.click()}
            type="button"
          >
            <Camera aria-hidden="true" className="h-4 w-4" />
            {pages.length ? t("Page suivante") : t("Prendre une photo")}
          </button>
          <button className={boutonNeutre} onClick={() => galerie.current?.click()} type="button">
            <Images aria-hidden="true" className="h-4 w-4" />
            {t("Choisir des photos")}
          </button>
        </div>
      )}
      <p className="max-w-prose text-pretty text-sm text-slate-700">
        {oubli ? `${oubli} ${quota}` : t("Eureka lit la photo, puis GradeTrack l’oublie : seul le texte est gardé. Cadrez le cours, sans nom ni visage. {0}", quota)}
      </p>
    </div>
  );
}
