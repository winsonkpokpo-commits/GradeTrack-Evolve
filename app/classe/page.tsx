import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { ProfessorWorkspace } from "@/components/school/professor-workspace";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function ClassePage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "professeur") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title="Espace professeur"
      subtitle="Classes gérées, référentiels, saisie de notes officielles et emploi du temps"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      quickActionHref="/ecole"
      quickActionLabel="Invitations scolaires"
    >
      <ProfessorWorkspace />
    </WorkspaceShell>
  );
}
