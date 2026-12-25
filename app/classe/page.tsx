import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { AnnoncesPanel } from "@/components/school/annonces-panel";
import { ProfessorWorkspace } from "@/components/school/professor-workspace";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function ClassePage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "professeur") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title={t("Mes classes")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      quickActionHref="/ecole"
      quickActionLabel={t("Inviter un élève")}
    >
      <ProfessorWorkspace annonces={<AnnoncesPanel />} />
    </WorkspaceShell>
  );
}
