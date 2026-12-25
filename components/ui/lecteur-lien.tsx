"use client";

import Image from "next/image";
import { type MouseEvent, type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { ExternalLink, X } from "lucide-react";

import { boutonNuit } from "@/components/ui/boutons";
import { TexteEnLigne } from "@/components/ui/texte-riche";
import { lireArticle, type Article, type BlocArticle } from "@/lib/api/recherche";
import { useT } from "@/lib/langue/contexte";
import { modeLecture } from "@/lib/ressources/lecture";

type Page = { url: string; titre: string };

function Bloc({ bloc }: { bloc: BlocArticle }) {
  const texte = <TexteEnLigne texte={bloc.texte} />;
  if (bloc.type === "titre") return <h3 className="mt-8 text-2xl font-bold">{texte}</h3>;
  if (bloc.type === "sous_titre") return <h4 className="mt-6 text-lg font-bold">{texte}</h4>;
  if (bloc.type === "puce")
    return <p className="mt-2 pl-5 before:-ml-4 before:mr-2 before:inline-block before:h-2 before:w-2 before:rounded-full before:bg-sauge-fonce before:content-['']">{texte}</p>;
  if (bloc.type === "image" && bloc.url)
    return (
      <figure className="mx-auto mt-5 w-fit max-w-full rounded-2xl bg-indigo-50 p-3">
        <Image alt={bloc.texte} className="mx-auto h-auto max-h-96 w-auto max-w-full rounded-lg bg-white" height={300} loading="lazy" referrerPolicy="no-referrer" src={bloc.url} unoptimized width={400} />
        {bloc.texte ? <figcaption className="mt-2 text-center text-sm text-slate-700">{texte}</figcaption> : null}
      </figure>
    );
  return <p className="mt-4">{texte}</p>;
}

function TexteArticle({ url }: { url: string }) {
  const t = useT();
  const [article, setArticle] = useState<Article | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    let actif = true;
    lireArticle(url)
      .then((lu) => actif && setArticle(lu))
      .catch((cause: unknown) => actif && setErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.")));
    return () => {
      actif = false;
    };
  }, [url, t]);

  return (
    <div
      aria-label={t("Texte de la page")}
      className="h-full overflow-y-auto overscroll-contain bg-white px-4 pb-10 pt-2 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
      role="region"
      tabIndex={0}
    >
      {erreur ? (
        <p className="mx-auto mt-4 max-w-prose rounded-2xl bg-red-50 p-4 text-red-900" role="alert">
          {t(erreur)}</p>
      ) : article ? (
        <article className="mx-auto max-w-prose break-words text-lg leading-8" lang="fr">
          {article.blocs.map((bloc, i) => (
            <Bloc bloc={bloc} key={i} />
          ))}
          <p className="mt-8 rounded-2xl bg-sable p-4 text-base">
            {t("Article « {0} » de {1}, écrit par ses contributeurs, sous licence Creative Commons BY-SA. Les tableaux et les auteurs sont sur la page d’origine.", article.titre, article.site)}
          </p>
        </article>
      ) : (
        <p className="p-6 text-center" role="status">
          {t("Ouverture de la page…")}
        </p>
      )}
    </div>
  );
}

function LecteurLien({ page, onFermer }: { page: Page; onFermer: () => void }) {
  const t = useT();
  const id = useId();
  const dialogue = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!dialogue.current?.open) dialogue.current?.showModal();
  }, []);

  return (
    <dialog
      aria-labelledby={id}
      className="modern-dialog m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-indigo-900 p-0 text-white"
      onClose={onFermer}
      ref={dialogue}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center gap-2 p-3">
          <h2 className="min-w-0 flex-1 truncate text-lg font-bold" id={id}>
            {page.titre}
          </h2>
          <a className={`${boutonNuit} !px-3`} href={page.url} rel="noopener noreferrer" target="_blank">
            <ExternalLink aria-hidden="true" className="h-5 w-5" />
            <span className="sr-only sm:not-sr-only">{t("Nouvel onglet")}</span>
          </a>
          <button
            aria-label={t("Fermer la page")}
            autoFocus
            className={`${boutonNuit} !px-3`}
            onClick={() => dialogue.current?.close()}
            type="button"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1">
          {modeLecture(page.url) === "article" ? (
            <TexteArticle url={page.url} />
          ) : (
            <iframe
              allow="fullscreen"
              className="h-full w-full bg-white"
              referrerPolicy="no-referrer"
              // Sans « allow-top-navigation » : le site ne peut pas remplacer GradeTrack.
              sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
              src={page.url}
              title={page.titre}
            />
          )}
        </div>
        {modeLecture(page.url) === "cadre" ? (
          <p className="px-3 py-2 text-center text-sm">
            {t("Page vide ou incomplète ? Ouvrez-la dans un nouvel onglet.")}
          </p>
        ) : null}
      </div>
    </dialog>
  );
}

/**
 * Lien lu dans GradeTrack quand le site le permet, sinon dans un nouvel onglet. C'est toujours
 * un vrai lien : appui long, clic du milieu et Ctrl + clic marchent comme partout.
 */
export function LienLisible({ url, titre, className, children }: Page & { className?: string; children: ReactNode }) {
  const t = useT();
  const [ouvert, setOuvert] = useState(false);
  const fermer = useCallback(() => setOuvert(false), []);
  const lisible = modeLecture(url) !== null;

  function ouvrir(event: MouseEvent<HTMLAnchorElement>) {
    if (!lisible || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setOuvert(true);
  }

  return (
    <>
      <a className={className} href={url} onClick={ouvrir} rel="noopener noreferrer" target="_blank">
        {children}
        {lisible ? null : <span className="sr-only"> {t("(nouvel onglet)")}</span>}
      </a>
      {ouvert ? <LecteurLien onFermer={fermer} page={{ url, titre }} /> : null}
    </>
  );
}
