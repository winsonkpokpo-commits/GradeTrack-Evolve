import { redirect } from "next/navigation";

import { SupervisionSysteme } from "@/components/admin/supervision";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function AdminPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "admin_systeme") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Supervision du système"
      subtitle="Écoles, comptes et usage de l’IA"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <SupervisionSysteme />
    </WorkspaceShell>
  );
}
