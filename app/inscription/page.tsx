import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { SignupForm } from "@/components/auth/signup-form";

export default function InscriptionPage() {
  return (
    <AuthSplitLayout
      badge="Compte autonome ou établissement"
      heading="Démarrez votre suivi en quelques secondes."
      description="Choisissez un compte élève ou une administration d’établissement. Les données d’un élève restent privées jusqu’à son consentement."
      formTitle="Créer un compte"
      formSubtitle="Configurez votre profil pour rejoindre GradeTrack-Evolve."
    >
      <ReveilApi />
      <SignupForm />
    </AuthSplitLayout>
  );
}
