import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Messagerie } from "@/components/messagerie/messagerie";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function SuiviMessagesPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "parent") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Messages"
      subtitle="Vos échanges avec les professeurs"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <Messagerie />
    </WorkspaceShell>
  );
}
