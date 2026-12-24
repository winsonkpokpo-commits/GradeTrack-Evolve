import type { Metadata } from "next";

import { PageQuestions } from "@/components/accueil/page-questions";
import { FournisseurLangue } from "@/components/langue/fournisseur";

export const metadata: Metadata = {
  title: "Frequently asked questions, GradeTrack",
  description: "Grades, Eureka, classes, parents and teachers: short answers.",
};

/** Servie à la place de la page française quand l'appareil est en anglais (middleware). */
export default function Page() {
  return (
    <FournisseurLangue langue="en">
      <PageQuestions langue="en" />
    </FournisseurLangue>
  );
}
