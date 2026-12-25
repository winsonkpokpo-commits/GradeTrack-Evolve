import { redirect } from "next/navigation";

import { SupervisionSysteme } from "@/components/admin/supervision";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function AdminPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin_systeme") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Supervision")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      sansEntete
    >
      <SupervisionSysteme />
    </WorkspaceShell>
  );
}
