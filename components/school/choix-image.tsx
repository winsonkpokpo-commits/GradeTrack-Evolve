"use client";

import { useState, type ReactNode } from "react";

import { reduireImage, TYPES_IMAGE } from "@/lib/ecole/image";
import { useT } from "@/lib/langue/contexte";

/** Zone à toucher pour choisir une image sur l'appareil. L'image est réduite avant l'envoi. */
export function ChoixImage({
  label,
  forme,
  className,
  children,
  onImage,
  onErreur,
}: {
  label: string;
  forme: "photo" | "logo";
  className: string;
  children: ReactNode;
  onImage: (image: string) => Promise<void>;
  onErreur: (message: string) => void;
}) {
  const t = useT();
  const [envoi, setEnvoi] = useState(false);
  return (
    <label
      aria-busy={envoi}
      className={`${className} cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-indigo-600 ${envoi ? "opacity-60" : ""}`}
    >
      {children}
      <input
        accept={TYPES_IMAGE}
        aria-label={label}
        className="sr-only"
        disabled={envoi}
        onChange={async (event) => {
          const entree = event.target;
          const fichier = entree.files?.[0];
          if (!fichier) return;
          setEnvoi(true);
          try {
            await onImage(await reduireImage(fichier, forme));
          } catch (cause) {
            onErreur(cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue."));
          } finally {
            // Permet de choisir de nouveau le même fichier.
            entree.value = "";
            setEnvoi(false);
          }
        }}
        type="file"
      />
    </label>
  );
}
