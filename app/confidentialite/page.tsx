import type { Metadata } from "next";

import { PageConfidentialite } from "@/components/accueil/page-confidentialite";

export const metadata: Metadata = {
  title: "Politique de confidentialité, GradeTrack",
  description: "Ce que GradeTrack garde, pourquoi, et qui peut le voir.",
};

export default function Page() {
  return <PageConfidentialite langue="fr" />;
}
