import { redirect } from "next/navigation";

import { CarnetsList } from "@/components/carnet/carnets-list";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function CarnetsPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Mes carnets"
      subtitle="Déposez un cours, GradeTrack en fait des fiches et un quiz."
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="carnets"
    >
      <CarnetsList />
    </WorkspaceShell>
  );
}
