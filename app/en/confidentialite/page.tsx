import type { Metadata } from "next";

import { PageConfidentialite } from "@/components/accueil/page-confidentialite";
import { FournisseurLangue } from "@/components/langue/fournisseur";

export const metadata: Metadata = {
  title: "Privacy policy, GradeTrack",
  description: "What GradeTrack keeps, why, and who can see it.",
};

/** Servie à la place de la page française quand l'appareil est en anglais (middleware). */
export default function Page() {
  return (
    <FournisseurLangue langue="en">
      <PageConfidentialite langue="en" />
    </FournisseurLangue>
  );
}
