import { DashboardShell } from "@/components/dashboard-shell";
import Link from "next/link";

export default function AdministrationPage() {
  return (
    <DashboardShell
      title="Administration établissement"
      roleLabel="Admin établissement"
      description={
        <>
          Gérez les invitations scolaires et le consentement des élèves.{" "}
          <Link
            href="/ecole"
            className="font-semibold text-indigo-700 underline underline-offset-2"
          >
            Ouvrir la gestion scolaire
          </Link>
        </>
      }
    />
  );
}