import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { MesAbsences } from "@/components/school/mes-absences";
import { MesBulletins } from "@/components/school/mes-bulletins";
import { MesQuiz } from "@/components/school/mes-quiz";
import { MonCahier } from "@/components/school/mon-cahier";
import { RejoindreClasse } from "@/components/school/rejoindre-classe";
import { SchoolConsentPanel } from "@/components/school/school-consent-panel";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { lireCodeClasse } from "@/lib/ecole/lien-classe";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Espace scolaire | GradeTrack",
};

export default async function EcolePage({
  searchParams,
}: {
  searchParams: Promise<{ classe?: string | string[] }>;
}) {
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
      title={mode === "eleve" ? "Mon espace scolaire" : "Inviter des élèves"}
      subtitle={
        mode === "eleve"
          ? "Invitations reçues, consentement explicite et liaisons actives"
          : "Invitations d’élèves, suivi du consentement et liaisons par classe"
      }
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage={mode === "eleve" ? "school" : undefined}
    >
      <div className="space-y-6">
        {mode === "eleve" ? (
          <>
            <MonCahier complet />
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
