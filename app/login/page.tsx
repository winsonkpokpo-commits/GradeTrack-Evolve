import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <AuthSplitLayout
      badge="Espace scolaire nouvelle génération"
      heading="Pilotez votre progression avec clarté."
      description="Suivez vos résultats, simulez vos prochaines évaluations et organisez vos révisions dans un espace moderne et sécurisé."
      formTitle="Connexion"
      formSubtitle="Connectez-vous pour accéder à votre espace GradeTrack-Evolve."
    >
      <ReveilApi />
      <LoginForm />
    </AuthSplitLayout>
  );
}
