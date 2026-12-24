import type { Metadata } from "next";

import { PageAccueil } from "@/components/accueil/page-accueil";

export const metadata: Metadata = {
  title: "GradeTrack, l’école claire pour tout le monde",
  description: "Notes, devoirs, révisions et bulletins des collèges et lycées, dans un seul espace.",
};

export default function Page() {
  return <PageAccueil langue="fr" />;
}
