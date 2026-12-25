import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { AdministrationEcole } from "@/components/school/administration-ecole";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function AdministrationPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin_etablissement") {
    redirect(getRoleHomePath(user.role));
  }

  return (
    <WorkspaceShell
      title={t("Mon école")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      quickActionHref="/ecole"
      quickActionLabel={t("Inviter ou lier un élève")}
    >
      <AdministrationEcole />
    </WorkspaceShell>
  );
}
