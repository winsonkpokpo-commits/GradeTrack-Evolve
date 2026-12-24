import { redirect } from "next/navigation";

import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { FilNouveautes } from "@/components/suivi/fil-nouveautes";
import { ParentFollowup } from "@/components/suivi/parent-followup";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { traducteurServeur } from "@/lib/langue/serveur";
import { getSessionUser } from "@/lib/session";

export default async function SuiviPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "parent") redirect(getRoleHomePath(user.role));
  const t = await traducteurServeur();

  return (
    <WorkspaceShell
      title={t("Suivi de mon enfant")}
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      sansEntete
    >
      <div className="space-y-4">
        <ParentInvitationClaim role="parent" />
        <ParentFollowup nouveautes={<FilNouveautes />} />
      </div>
    </WorkspaceShell>
  );
}
