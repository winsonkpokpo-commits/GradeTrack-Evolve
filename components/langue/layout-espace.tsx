import type { ReactNode } from "react";

import { FournisseurLangue } from "@/components/langue/fournisseur";
import { langueServeur } from "@/lib/langue/serveur";

/** Commun à tous les espaces connectés : la langue choisie sur l'appareil. */
export default async function LayoutEspace({ children }: { children: ReactNode }) {
  return <FournisseurLangue langue={await langueServeur()}>{children}</FournisseurLangue>;
}
