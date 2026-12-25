"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { Building2, Eye, EyeOff, FlaskConical, GraduationCap } from "lucide-react";

import { signup, type AuthState } from "@/lib/actions/auth";
import { AGE_SANS_PARENT } from "@/lib/confidentialite";
import { useT } from "@/lib/langue/contexte";

export function SignupForm() {
  const t = useT();
  const accord = useRef<HTMLInputElement>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [typeCompte, setTypeCompte] = useState<"eleve" | "admin_etablissement">(
    "eleve",
  );
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    signup,
    { error: null },
  );

  const inputClass =
    "min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

  return (
    <form action={formAction} className="space-y-4">
      {state?.error ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
        >
          {t(state.error)}</p>
      ) : null}
      {state?.success ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-700"
        >
          {t(state.success)}</p>
      ) : null}

      <fieldset className="space-y-2.5">
        <legend className="mb-2 text-sm font-semibold text-slate-800">
          {t("Type de compte")}
        </legend>
        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
            typeCompte === "eleve"
              ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/20"
              : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
          }`}
        >
          <input
            type="radio"
            name="type_compte"
            value="eleve"
            checked={typeCompte === "eleve"}
            onChange={() => setTypeCompte("eleve")}
            className="mt-1 accent-indigo-600"
          />
          <span className="flex-1">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <GraduationCap className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              {t("Élève")}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-slate-600">
              {t("Suivez vos notes et organisez vos révisions.")}
            </span>
          </span>
        </label>

        <label
          className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition ${
            typeCompte === "admin_etablissement"
              ? "border-indigo-600 bg-indigo-50/60 ring-1 ring-indigo-600/20"
              : "border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
          }`}
        >
          <input
            type="radio"
            name="type_compte"
            value="admin_etablissement"
            checked={typeCompte === "admin_etablissement"}
            onChange={() => setTypeCompte("admin_etablissement")}
            className="mt-1 accent-indigo-600"
          />
          <span className="flex-1">
            <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Building2 className="h-4 w-4 text-cyan-600" aria-hidden="true" />
              {t("Administration d’établissement")}
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-slate-600">
              {t("Créez une école ou demandez à rejoindre une école existante. Aucun dossier élève n’est accessible sans son acceptation.")}
            </span>
          </span>
        </label>
        <p className="flex items-center gap-2 px-3.5 text-sm text-slate-700">
          <span className="rounded-full bg-sable px-2.5 py-0.5 font-bold text-indigo-900">{t("À venir")}</span>
          {t("Étudiant à l’université")}
        </p>
      </fieldset>

      <div className="flex items-start gap-3 rounded-xl bg-sable p-3.5 text-sm text-indigo-900">
        <FlaskConical className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-bold">{t("GradeTrack est un prototype")}</p>
          <p className="mt-0.5">{t("N’entrez pas de vraies données : un faux nom et de fausses notes suffisent. Seul l’e-mail doit exister.")}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="nom" className="mb-1.5 block text-sm font-medium text-slate-700">
            {t("Nom")}
          </label>
          <input
            id="nom"
            name="nom"
            type="text"
            autoComplete="family-name"
            required
            className={inputClass}
          />
        </div>

        <div>
          <label htmlFor="prenom" className="mb-1.5 block text-sm font-medium text-slate-700">
            {t("Prénom")}
          </label>
          <input
            id="prenom"
            name="prenom"
            type="text"
            autoComplete="given-name"
            required
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-slate-700">
          {t("Adresse e-mail")}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          spellCheck={false}
          required
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-slate-700">
          {t("Mot de passe")}
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            required
            className={`${inputClass} pr-20`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={
              showPassword ? t("Masquer le mot de passe") : t("Afficher le mot de passe")
            }
            className="absolute inset-y-1.5 right-1.5 inline-flex items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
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

      {typeCompte === "eleve" ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-indigo-50 p-3.5 text-sm font-medium text-slate-900">
          <input
            ref={accord}
            type="checkbox"
            name="accord"
            required
            className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-700"
          />
          {t("J’ai au moins {0} ans, ou un parent est d’accord pour que je crée ce compte.", AGE_SANS_PARENT)}
        </label>
      ) : null}
      <p className="text-sm text-slate-700">
        {t("En créant un compte, vous acceptez que GradeTrack garde vos données comme l’explique cette page :")}{" "}
        <Link className="font-bold text-indigo-700 hover:text-indigo-900" href="/confidentialite" target="_blank">
          {t("Politique de confidentialité")}
        </Link>
      </p>

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 w-full rounded-xl bg-indigo-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending
          ? t("Création du compte…")
          : typeCompte === "eleve"
            ? t("Créer mon compte élève")
            : t("Continuer comme admin")}
      </button>

      <a
        href={`/auth/google?type_compte=${typeCompte}`}
        // Le même accord vaut pour Google, qui ne passe pas par le formulaire.
        onClick={(event) => {
          if (accord.current && !accord.current.reportValidity()) event.preventDefault();
        }}
        className="flex min-h-11 w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
      >
        {typeCompte === "eleve"
          ? t("Créer un compte élève avec Google")
          : t("Créer un compte administrateur avec Google")}
      </a>

      <p className="pt-1 text-center text-sm text-slate-500">
        {t("Déjà un compte ?")}{" "}
        <Link
          href="/login"
          className="font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
        >
          {t("Se connecter")}
        </Link>
      </p>
    </form>
  );
}
