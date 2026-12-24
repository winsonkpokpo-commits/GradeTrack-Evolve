import { redirect } from "next/navigation";

import { ReviewSession } from "@/components/revision/review-session";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";
import { traducteurServeur } from "@/lib/langue/serveur";

export default async function RevisionsPage() {
  const t = await traducteurServeur();
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title={t("Révisions du jour")}
      subtitle={t("Lisez la question, cherchez la réponse, puis vérifiez.")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="revisions"
    >
      <ReviewSession />
    </WorkspaceShell>
  );
}
