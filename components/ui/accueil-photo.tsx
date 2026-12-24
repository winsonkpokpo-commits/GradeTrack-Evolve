import type { ComponentProps, ReactNode } from "react";

import { Photo } from "@/components/ui/photo";

/** Grand bloc photo en tête d'un espace : un titre, une phrase utile, une ou deux actions. */
export function AccueilPhoto({
  photo,
  titre: Titre = "h2",
  texte,
  children,
  actions,
}: {
  photo: ComponentProps<typeof Photo>["nom"];
  titre?: "h1" | "h2";
  children: ReactNode;
  texte?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <section className="relative isolate flex min-h-96 flex-col justify-end overflow-hidden rounded-3xl p-5 text-white sm:p-10">
      <Photo nom={photo} prioritaire taille="(min-width: 1024px) 46rem, 100vw" />
      {/* Le texte peut être long : le bas de la photo s'assombrit sur toute la largeur. */}
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-4/5 bg-gradient-to-t from-indigo-950/90 via-indigo-950/70 to-transparent" />
      <Titre className="break-words text-4xl font-bold leading-[1.05] sm:text-6xl">{children}</Titre>
      {texte ? <div className="mt-3 max-w-prose text-pretty text-lg text-indigo-50">{texte}</div> : null}
      {actions ? <div className="mt-6 flex flex-wrap gap-2">{actions}</div> : null}
    </section>
  );
}
