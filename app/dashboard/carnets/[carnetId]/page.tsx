import { redirect } from "next/navigation";

import { CarnetWorkspace } from "@/components/carnet/carnet-workspace";
import { WorkspaceShell } from "@/components/layout/workspace-shell";
import { getRoleHomePath, ROLE_LABELS } from "@/lib/auth";
import { getSessionUser } from "@/lib/session";

export default async function CarnetPage({
  params,
}: {
  params: Promise<{ carnetId: string }>;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  if (user.role !== "eleve") redirect(getRoleHomePath(user.role));
  const { carnetId } = await params;

  return (
    <WorkspaceShell
      title="Carnet"
      subtitle="Sources du carnet et recherche dans le texte"
      role={user.role}
      roleLabel={ROLE_LABELS[user.role]}
      userEmail={user.email}
      currentStudentPage="carnets"
    >
      <CarnetWorkspace carnetId={carnetId} />
    </WorkspaceShell>
  );
}
