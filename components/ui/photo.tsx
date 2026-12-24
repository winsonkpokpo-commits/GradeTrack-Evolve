import Image from "next/image";

/**
 * Photo de fond sous un voile bleu nuit. Le parent est `relative isolate overflow-hidden`.
 * Décorative : le texte posé dessus dit déjà tout.
 */
export function Photo({
  nom,
  prioritaire = false,
  cadrage = "object-[62%_26%]",
  taille = "100vw",
}: {
  nom: "duo" | "biblio" | "mains" | "campus";
  prioritaire?: boolean;
  cadrage?: string;
  taille?: string;
}) {
  return (
    <span aria-hidden="true" className="voile absolute inset-0 -z-10 bg-indigo-950">
      <Image
        alt=""
        className={`object-cover max-lg:!h-3/4 ${cadrage}`}
        fill
        priority={prioritaire}
        sizes={taille}
        src={`/photos/${nom}.webp`}
      />
    </span>
  );
}
