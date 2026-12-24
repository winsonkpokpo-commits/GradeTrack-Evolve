import { AuthSplitLayout } from "@/components/auth/auth-split-layout";
import { ReveilApi } from "@/components/auth/reveil-api";
import { LoginForm } from "@/components/auth/login-form";

export default function LoginPage() {
  return (
    <AuthSplitLayout
      heading="Content de vous revoir."
      description="Vos notes, vos devoirs et vos révisions vous attendent."
      formTitle="Connexion"
      formSubtitle="Entrez dans votre espace GradeTrack."
    >
      <ReveilApi />
      <LoginForm />
    </AuthSplitLayout>
  );
}
