import { redirect } from "next/navigation";

import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { LienMessages } from "@/components/messagerie/lien-messages";
import { FilNouveautes } from "@/components/suivi/fil-nouveautes";
import { ParentFollowup } from "@/components/suivi/parent-followup";
import { ParentInvitationClaim } from "@/components/auth/parent-invitation-claim";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function SuiviPage() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "parent") redirect(getRoleHomePath(user.role));

  return (
    <WorkspaceShell
      title="Suivi de mon enfant"
      subtitle="Résultats accessibles uniquement après consentement"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
    >
      <div className="space-y-6">
        <ParentInvitationClaim role="parent" />
        <LienMessages href="/suivi/messages" texte="Écrire à un professeur" />
        <FilNouveautes />
        <ParentFollowup />
      </div>
    </WorkspaceShell>
  );
}