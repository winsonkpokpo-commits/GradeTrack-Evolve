import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Entraide } from "@/components/school/entraide";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { traducteurServeur } from "@/lib/langue/serveur";
import { getSessionUser } from "@/lib/session";

export const metadata: Metadata = {
  title: "Entraide | GradeTrack",
};

export default async function EntraidePage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  // Les professeurs et la direction lisent l'entraide dans la page de la classe.
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      currentStudentPage="school"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      subtitle={t("Posez une question, aidez un camarade.")}
      title={t("Entraide de la classe")}
      userEmail={user.email}
    >
      <Entraide />
    </WorkspaceShell>
  );
}
