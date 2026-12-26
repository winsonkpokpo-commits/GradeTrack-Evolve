import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { EntraideAccueil } from "@/components/school/entraide-accueil";
import { MesAbsences } from "@/components/school/mes-absences";
import { MesBulletins } from "@/components/school/mes-bulletins";
import { MesExercices } from "@/components/school/mes-exercices";
import { MesRattrapages } from "@/components/school/mes-rattrapages";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { RejoindreClasse } from "@/components/school/rejoindre-classe";
import { SchoolConsentPanel } from "@/components/school/school-consent-panel";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { lireCodeClasse } from "@/lib/ecole/lien-classe";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export const metadata: Metadata = {
  title: "Espace scolaire | GradeTrack",
};

export default async function EcolePage({
  searchParams,
}: {
  searchParams: Promise<{ classe?: string | string[] }>;
}) {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const mode =
    user.role === "eleve"
      ? "eleve"
      : user.role === "professeur" || user.role === "admin_etablissement"
        ? "personnel"
        : null;

  if (!mode) redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={mode === "eleve" ? t("Mon école") : t("Inviter des élèves")}
      subtitle={
        mode === "eleve"
          ? t("Le travail à faire, les quiz, les bulletins et les absences.")
          : t("Par e-mail, un élève à la fois. Pour toute la classe, utilisez le code de la classe.")
      }
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage={mode === "eleve" ? "school" : undefined}
    >
      <div className="space-y-6">
        {mode === "eleve" ? (
          <>
            <EntraideAccueil />
            <MonCahier complet />
            <MesRattrapages />
            <MesExercices />
            <MesQuiz />
            <MesBulletins />
            <MesAbsences />
            <RejoindreClasse codeInitial={lireCodeClasse((await searchParams).classe)} />
          </>
        ) : null}
        <SchoolConsentPanel mode={mode} />
      </div>
    </WorkspaceShell>
  );
}
