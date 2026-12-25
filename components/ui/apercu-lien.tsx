"use client";

import Image from "next/image";
import { BookOpenText, ExternalLink } from "lucide-react";

import { styleMatiere } from "@/components/school/pastille-matiere";
import { LienLisible } from "@/components/ui/lecteur-lien";
import { modeLecture } from "@/lib/ressources/lecture";
import { miniatureDe, siteDe } from "@/lib/ressources/miniatures";

/** Image du site ou, à défaut, la couleur et l'icône de la matière. Décorative : le titre est à côté. */
export function Miniature({ url, matiere, className = "" }: { url: string; matiere: string; className?: string }) {
  const image = miniatureDe(url);
  const { icone: Icone, plein } = styleMatiere(matiere);
  return (
    <span aria-hidden="true" className={`relative block aspect-video shrink-0 overflow-hidden ${className}`}>
      {image ? (
        <Image alt="" className="h-full w-full object-cover object-top" height={270} loading="lazy" src={image} unoptimized width={480} />
      ) : (
        <span className={`grid h-full w-full place-items-center text-white ${plein}`}>
          <Icone className="h-2/5 w-2/5 opacity-90" />
        </span>
      )}
    </span>
  );
}

/** Lien montré comme dans une messagerie : image, titre, site. Lu dans GradeTrack si le site le permet. */
export function ApercuLien({ url, titre, matiere }: { url: string; titre: string; matiere: string }) {
  const Icone = modeLecture(url) ? BookOpenText : ExternalLink;
  return (
    <LienLisible
      className="group flex items-center gap-3 overflow-hidden rounded-xl border border-slate-200 bg-white pr-3 hover:border-indigo-300 hover:bg-indigo-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      titre={titre}
      url={url}
    >
      <Miniature className="w-28" matiere={matiere} url={url} />
      <span className="min-w-0 flex-1 py-2 text-left">
        <span className="line-clamp-2 break-words text-sm font-semibold text-slate-900">{titre}</span>
        <span aria-hidden="true" className="block truncate text-xs text-slate-600">
          {siteDe(url)}
        </span>
      </span>
      <Icone aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-700" />
    </LienLisible>
  );
}
