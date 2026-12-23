"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

import { fetchNonLus } from "@/lib/api/messagerie";

const EVENEMENT = "gradetrack:messages-lus";

/** À appeler après une lecture : les compteurs affichés se mettent à jour. */
export const annoncerLecture = () => window.dispatchEvent(new Event(EVENEMENT));

/** Messages non lus ; 0 en cas d'échec, car la page Messages affiche déjà l'erreur. */
export function useNonLus(actif = true): number {
  const pathname = usePathname();
  const [nombre, setNombre] = useState(0);
  useEffect(() => {
    if (!actif) return;
    let monte = true;
    const lire = () =>
      void fetchNonLus()
        .then((n) => monte && setNombre(n))
        .catch(() => undefined);
    lire();
    window.addEventListener(EVENEMENT, lire);
    return () => {
      monte = false;
      window.removeEventListener(EVENEMENT, lire);
    };
  }, [actif, pathname]);
  return nombre;
}
