"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { Eye, EyeOff, Lock, Mail } from "lucide-react";

import { login, type AuthState } from "@/lib/actions/auth";
import { useT } from "@/lib/langue/contexte";

/** Sur téléphone, le formulaire est sous la présentation : on y amène l’élève. */
function amenerALecran(element: HTMLElement | null) {
  element?.scrollIntoView?.({ block: "center" });
}

const authErrorMessages: Record<string, string> = {
  google:
    "La connexion Google n’a pas abouti. Réessayez ou vérifiez la configuration du fournisseur.",
  session:
    "La connexion a été acceptée, mais la session n’a pas pu être rétablie. Réessayez et contactez le support si le problème persiste.",
  required: "Connectez-vous pour accéder à cette page.",
  email_link:
    "Votre adresse est confirmée, mais le lien n’a pas pu ouvrir de session (lien expiré ou ouvert sur un autre appareil). Connectez-vous avec votre e-mail et votre mot de passe.",
  configuration:
    "Le service d’authentification est mal configuré. Contactez le support.",
  profile:
    "Votre compte est authentifié, mais son profil est indisponible. Réessayez ou contactez le support.",
};

export function LoginForm() {
  const t = useT();
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [compteSupprime, setCompteSupprime] = useState(false);
  const [classeScannee, setClasseScannee] = useState(false);
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    login,
    { error: null },
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get("auth_error");
    setAuthError(errorCode ? authErrorMessages[errorCode] ?? null : null);
    setCompteSupprime(params.get("compte") === "supprime");
    setClasseScannee(params.get("invitation") === "classe");
  }, []);

  return (
    <form action={formAction} className="space-y-4">
      {compteSupprime ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          {t("Votre compte et toutes ses données ont été supprimés.")}
        </p>
      ) : null}
      {classeScannee ? (
        <p
          ref={amenerALecran}
          role="status"
          className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2.5 text-sm text-indigo-950"
        >
          {t("Connectez-vous, ou créez un compte élève : la classe scannée s’affichera ensuite.")}
        </p>
      ) : null}
      {authError ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {authError}
        </p>
      ) : null}
      {state?.error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {t(state.error)}</p>
      ) : null}

      <div>
        <label
          htmlFor="email"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t("Adresse e-mail")}
        </label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            spellCheck={false}
            required
            placeholder="nom@exemple.fr"
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="password"
          className="mb-1.5 block text-sm font-medium text-slate-700"
        >
          {t("Mot de passe")}
        </label>
        <div className="relative">
          <Lock
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-20 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20"
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={
              showPassword ? t("Masquer le mot de passe") : t("Afficher le mot de passe")
            }
            className="absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 transition hover:bg-slate-100"
          >
            {showPassword ? (
              <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{showPassword ? t("Masquer") : t("Afficher")}</span>
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-xl bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? t("Connexion…") : t("Se connecter")}
      </button>

      <a
        href="/auth/google"
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        {t("Continuer avec Google")}
      </a>

      <p className="pt-1 text-center text-sm text-slate-500">
        {t("Pas encore de compte ?")}{" "}
        <Link
          href="/inscription"
          className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          {t("Créer un compte")}
        </Link>
      </p>
    </form>
  );
}
