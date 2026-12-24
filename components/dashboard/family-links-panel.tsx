"use client";

import { useEffect, useId, useState, type FormEvent } from "react";

import { ChevronDown, UserPlus } from "lucide-react";

import {
  accepterDemandeParent,
  demanderLienParent,
  fetchDemandesParent,
  fetchParentsLies,
  revoquerParent,
  type DemandeParent,
  type ParentLie,
} from "@/lib/api/suivi";
import { useT } from "@/lib/langue/contexte";

const TYPES_LIEN = [
  { value: "pere", label: "Père" },
  { value: "mere", label: "Mère" },
  { value: "tuteur", label: "Tuteur ou tutrice" },
  { value: "autre", label: "Autre" },
] as const;

export function FamilyLinksPanel() {
  const t = useT();
  const headingId = useId();
  const emailId = useId();
  const [email, setEmail] = useState("");
  const [lien, setLien] = useState("autre");
  const [demandes, setDemandes] = useState<DemandeParent[]>([]);
  const [parentsActifs, setParentsActifs] = useState<ParentLie[]>([]);
  const [revocationEnCours, setRevocationEnCours] = useState<string | null>(null);
  const [chargement, setChargement] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [emailSoumis, setEmailSoumis] = useState(false);
  const [emailValide, setEmailValide] = useState(true);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function chargerParentsActifs() {
    return fetchParentsLies().then((parents) =>
      setParentsActifs(parents.filter((parent) => parent.statut === "actif")),
    );
  }

  useEffect(() => {
    void Promise.all([fetchDemandesParent().then(setDemandes), chargerParentsActifs()])
      .catch((cause) => {
        setErreur(cause instanceof Error ? cause.message : t("Chargement impossible."));
      })
      .finally(() => setChargement(false));
  }, [t]);

  async function soumettreDemande(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const champEmail = event.currentTarget.elements.namedItem("parent_email");
    if (!(champEmail instanceof HTMLInputElement)) return;
    setEmailSoumis(true);
    setEmailValide(champEmail.validity.valid);
    if (!champEmail.validity.valid) {
      champEmail.reportValidity();
      return;
    }

    setEnvoi(true);
    setErreur(null);
    setMessage(null);
    try {
      await demanderLienParent(email.trim(), lien);
      setEmail("");
      setMessage(
        t("Si une invitation est disponible pour cette adresse, son titulaire pourra se connecter avec Google et réclamer le lien. Les résultats resteront inaccessibles jusqu'à ton acceptation."),
      );
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Envoi impossible."));
    } finally {
      setEnvoi(false);
    }
  }

  async function accepter(utilisateurId: string) {
    setErreur(null);
    setMessage(null);
    try {
      await accepterDemandeParent(utilisateurId);
      setDemandes((actuelles) =>
        actuelles.filter((demande) => demande.utilisateurId !== utilisateurId),
      );
      setMessage(t("Le lien Parent a été activé."));
      await chargerParentsActifs();
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Acceptation impossible."));
    }
  }

  async function retirer(utilisateurId: string, demandeEnAttente: boolean) {
    setErreur(null);
    setMessage(null);
    setRevocationEnCours(utilisateurId);
    try {
      await revoquerParent(utilisateurId);
      setDemandes((actuelles) =>
        actuelles.filter((demande) => demande.utilisateurId !== utilisateurId),
      );
      setParentsActifs((actuels) =>
        actuels.filter((parent) => parent.utilisateurId !== utilisateurId),
      );
      setMessage(
        demandeEnAttente
          ? t("La demande a été refusée.")
          : t("Ce parent n’a plus accès à tes résultats. Tu pourras l’inviter à nouveau."),
      );
    } catch (cause) {
      setErreur(cause instanceof Error ? cause.message : t("Retrait impossible."));
    } finally {
      setRevocationEnCours(null);
    }
  }

  return (
    <section
      className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6"
      aria-labelledby={headingId}
    >
      <div>
        <h2 id={headingId} className="text-xl font-bold text-slate-900">
          {t("Accès Parent")}
        </h2>
        <p className="mt-1 text-sm leading-6 text-slate-600">
          {t("L’accès aux résultats reste bloqué jusqu’à ton acceptation. Une demande ne révèle aucune note avant cette étape.")}
        </p>
      </div>

      {message ? <p className="text-sm text-emerald-700" role="status">{t(message)}</p> : null}
      {erreur ? <p className="text-sm text-rose-700" role="alert">{t(erreur)}</p> : null}

      <div className="border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">{t("Demandes à confirmer")}</h3>
        {chargement ? (
          <p className="mt-2 text-sm text-slate-500" role="status">{t("Chargement...")}</p>
        ) : demandes.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">{t("Aucune demande en attente.")}</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {demandes.map((demande) => (
              <li
                key={demande.utilisateurId}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <p className="font-medium text-slate-900">
                    {demande.prenom} {demande.nom}
                  </p>
                  <p className="text-slate-500">{demande.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void accepter(demande.utilisateurId)}
                    className="min-h-11 rounded-lg border border-indigo-200 px-3 text-sm font-medium text-indigo-700 hover:bg-indigo-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                  >
                    {t("Accepter l’accès")}
                  </button>
                  <button
                    type="button"
                    disabled={revocationEnCours === demande.utilisateurId}
                    onClick={() => void retirer(demande.utilisateurId, true)}
                    aria-label={t("Refuser la demande de {0} {1}", demande.prenom, demande.nom)}
                    className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                  >
                    {t("Refuser")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t border-slate-100 pt-4">
        <h3 className="text-sm font-semibold text-slate-900">{t("Parents ayant accès")}</h3>
        {chargement ? null : parentsActifs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">{t("Aucun parent n’a accès à tes résultats.")}</p>
        ) : (
          <ul className="mt-3 space-y-3">
            {parentsActifs.map((parent) => (
              <li
                key={parent.utilisateurId}
                className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="text-sm">
                  <p className="font-medium text-slate-900">
                    {parent.prenom} {parent.nom}
                  </p>
                  <p className="text-slate-500">{parent.email}</p>
                </div>
                <button
                  type="button"
                  disabled={revocationEnCours === parent.utilisateurId}
                  onClick={() => void retirer(parent.utilisateurId, false)}
                  aria-label={t("Retirer l’accès de {0} {1}", parent.prenom, parent.nom)}
                  className="min-h-11 rounded-lg border border-rose-200 px-3 text-sm font-medium text-rose-700 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-600 disabled:opacity-60"
                >
                  {revocationEnCours === parent.utilisateurId ? t("Retrait...") : t("Retirer l’accès")}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <details className="group rounded-xl border border-slate-300">
        <summary className="flex min-h-12 cursor-pointer items-center gap-2 rounded-xl px-4 font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600 [&::-webkit-details-marker]:hidden">
          <UserPlus aria-hidden="true" className="h-5 w-5 text-indigo-700" />
          {t("Inviter un parent")}
          <ChevronDown aria-hidden="true" className="ml-auto h-5 w-5 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
        </summary>
        <div className="p-4 pt-2">
          <form
            method="post"
            aria-labelledby={headingId}
            className="space-y-4"
            onSubmit={soumettreDemande}
          >
            <div>
              <label htmlFor={emailId} className="block text-sm font-medium text-slate-700">
                {t("Adresse e-mail du compte Parent")}
              </label>
              <p id={`${emailId}-hint`} className="mt-1 text-xs text-slate-500">
                {t("Le destinataire pourra créer son compte avec Google. Aucun résultat ne sera partagé avant ton acceptation.")}
              </p>
              <input
                id={emailId}
                name="parent_email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={254}
                aria-invalid={emailSoumis && !emailValide}
                aria-describedby={
                  emailSoumis && !emailValide
                    ? `${emailId}-hint ${emailId}-error`
                    : `${emailId}-hint`
                }
                value={email}
                onInvalid={() => {
                  setEmailSoumis(true);
                  setEmailValide(false);
                }}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (emailSoumis) {
                    setEmailValide(event.currentTarget.validity.valid);
                  }
                }}
                className="mt-2 min-h-12 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 aria-invalid:border-rose-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
              />
              {emailSoumis && !emailValide ? (
                <p id={`${emailId}-error`} className="mt-1 text-sm text-rose-700">
                  {t("Erreur : entre une adresse e-mail valide.")}
                </p>
              ) : null}
            </div>

            <fieldset>
              <legend className="text-sm font-medium text-slate-700">
                {t("Lien avec l’élève")}
              </legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {TYPES_LIEN.map((option) => (
                  <label
                    key={option.value}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 text-sm text-slate-700"
                  >
                    <input
                      type="radio"
                      name="lien"
                      value={option.value}
                      checked={lien === option.value}
                      onChange={() => setLien(option.value)}
                      className="accent-indigo-600"
                    />
                    {t(option.label)}</label>
                ))}
              </div>
            </fieldset>

            <button
              type="submit"
              disabled={envoi}
              className="min-h-11 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
            >
              {envoi ? t("Envoi...") : t("Envoyer la demande")}
            </button>
          </form>
        </div>
      </details>
    </section>
  );
}
