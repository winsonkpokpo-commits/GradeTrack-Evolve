"use client";

import Link from "next/link";
import { useActionState, useState } from "react";

import { signup, type AuthState } from "@/lib/actions/auth";

export function SignupForm() {
  const [showPassword, setShowPassword] = useState(false);
  const [typeCompte, setTypeCompte] = useState<"eleve" | "admin_etablissement">(
    "eleve",
  );
  const [state, formAction, pending] = useActionState<AuthState, FormData>(
    signup,
    { error: null },
  );

  return (
    <form action={formAction} className="space-y-4">
      {state?.error && (
        <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      {state?.success && (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {state.success}
        </p>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium text-slate-700">
          Type de compte
        </legend>
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
          <input
            type="radio"
            name="type_compte"
            value="eleve"
            checked={typeCompte === "eleve"}
            onChange={() => setTypeCompte("eleve")}
            className="mt-1 accent-blue-600"
          />
          <span>
            <span className="block text-sm font-medium text-slate-900">Élève</span>
            <span className="block text-xs text-slate-600">
              Suivez vos notes et organisez vos révisions.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-3">
          <input
            type="radio"
            name="type_compte"
            value="admin_etablissement"
            checked={typeCompte === "admin_etablissement"}
            onChange={() => setTypeCompte("admin_etablissement")}
            className="mt-1 accent-blue-600"
          />
          <span>
            <span className="block text-sm font-medium text-slate-900">
              Administration d’établissement
            </span>
            <span className="block text-xs text-slate-600">
              Créez une école ou demandez à rejoindre une école existante.
              Aucun dossier élève n’est accessible sans son acceptation.
            </span>
          </span>
        </label>
      </fieldset>

      <div>
        <label htmlFor="nom" className="mb-1 block text-sm font-medium text-slate-700">
          Nom
        </label>
        <input
          id="nom"
          name="nom"
          type="text"
          autoComplete="family-name"
          required
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="prenom" className="mb-1 block text-sm font-medium text-slate-700">
          Prénom
        </label>
        <input
          id="prenom"
          name="prenom"
          type="text"
          autoComplete="given-name"
          required
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">
          Adresse e-mail
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm bg-white text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
      </div>

      <div>
        <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">
          Mot de passe
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            minLength={8}
            required
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 pr-16 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => setShowPassword((visible) => !visible)}
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute inset-y-0 right-2 my-auto h-8 rounded px-2 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            {showPassword ? "Masquer" : "Afficher"}
          </button>
        </div>
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending
          ? "Création du compte…"
          : typeCompte === "eleve"
            ? "Créer mon compte élève"
            : "Continuer comme admin"}
      </button>

      <p className="text-center text-sm text-slate-500">
        Déjà un compte ?{" "}
        <Link href="/login" className="font-medium text-blue-600 hover:underline">
          Se connecter
        </Link>
      </p>
    </form>
  );
}