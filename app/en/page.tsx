import type { Metadata } from "next";

import { PageAccueil } from "@/components/accueil/page-accueil";
import { FournisseurLangue } from "@/components/langue/fournisseur";

export const metadata: Metadata = {
  title: "GradeTrack, school made clear for everyone",
  description: "Grades, homework, revision and report cards for secondary schools, in one place.",
};

/** Servie à la place de la page française quand l'appareil est en anglais (middleware). */
export default function Page() {
  return (
    <FournisseurLangue langue="en">
      <PageAccueil langue="en" />
    </FournisseurLangue>
  );
}
