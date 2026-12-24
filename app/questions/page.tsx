import type { Metadata } from "next";

import { PageQuestions } from "@/components/accueil/page-questions";

export const metadata: Metadata = {
  title: "Questions fréquentes, GradeTrack",
  description: "Notes, Eureka, classe, parents et professeurs : les réponses courtes.",
};

export default function Page() {
  return <PageQuestions langue="fr" />;
}
