import { redirect } from "next/navigation";

import { CarnetsList } from "@/components/carnet/carnets-list";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function CarnetsPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Mes carnets")}
      subtitle={t("Déposez un cours, GradeTrack en fait des fiches et un quiz.")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="carnets"
    >
      <CarnetsList />
    </WorkspaceShell>
  );
}
