import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { Messagerie } from "@/components/messagerie/messagerie";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function ClasseMessagesPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "professeur") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Messages")}
      subtitle={t("Vos échanges avec les parents")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <Messagerie />
    </WorkspaceShell>
  );
}
