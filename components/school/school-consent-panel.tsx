"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import {
  accepterInvitationScolaire,
  annulerInvitationScolaire,
  creerInvitationScolaire,
  fetchClassesScolairesGerees,
  fetchInvitationsScolaires,
  fetchLiaisonsScolaires,
  revoquerLiaisonScolaire,
  type ClasseScolaireGeree,
  type InvitationScolaire,
  type LiaisonScolaire,
} from "@/lib/api/ecole";

type SchoolConsentPanelProps = {
  mode: "eleve" | "personnel";
};

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : "Une erreur inattendue est survenue. Réessayez.";
}

function versDateLocaleInput(date: Date): string {
  const decalage = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - decalage).toISOString().slice(0, 16);
}

function dateExpirationParDefaut(): string {
  return versDateLocaleInput(new Date(Date.now() + 30 * 24 * 60 * 60 * 1000));
}

function afficherDateUtc(valeur: string): string {
  return `${new Intl.DateTimeFormat("fr-FR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(new Date(valeur))} UTC`;
}

export function SchoolConsentPanel({ mode }: SchoolConsentPanelProps) {
  const [invitations, setInvitations] = useState<InvitationScolaire[]>([]);
  const [classes, setClasses] = useState<ClasseScolaireGeree[]>([]);
  const [liaisons, setLiaisons] = useState<LiaisonScolaire[]>([]);
  const [email, setEmail] = useState("");
  const [expiration, setExpiration] = useState(dateExpirationParDefaut);
  const [chargement, setChargement] = useState(true);
  const [enregistrement, setEnregistrement] = useState(false);
  const [invitationActive, setInvitationActive] = useState<string | null>(null);
  const [liaisonActive, setLiaisonActive] = useState<string | null>(null);
  const [invitationAAnnuler, setInvitationAAnnuler] =
    useState<InvitationScolaire | null>(null);
  const [liaisonARevoquer, setLiaisonARevoquer] =
    useState<LiaisonScolaire | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState("");
  const dialogueRef = useRef<HTMLDialogElement>(null);
  const dialogueRevocationRef = useRef<HTMLDialogElement>(null);

  async function chargerDonnees() {
    setChargement(true);
    setErreur(null);
    try {
      const [invitationsChargees, classesChargees, liaisonsChargees] =
        await Promise.all([
          fetchInvitationsScolaires(),
          mode === "personnel"
            ? fetchClassesScolairesGerees()
            : Promise.resolve([]),
          fetchLiaisonsScolaires(),
        ]);
      setInvitations(invitationsChargees);
      setClasses(classesChargees);
      setLiaisons(liaisonsChargees);
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }

  useEffect(() => {
    void chargerDonnees();
  }, [mode]);

  async function soumettreInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setStatut("");
    const donnees = new FormData(event.currentTarget);
    const classeId = donnees.get("classe_id");
    const emailInvite = donnees.get("email_invite");
    const expirationLocale = donnees.get("expire_le");

    if (
      typeof classeId !== "string" ||
      typeof emailInvite !== "string" ||
      typeof expirationLocale !== "string"
    ) {
      setErreur("Sélectionnez une classe et complétez les champs requis.");
      return;
    }

    const expirationIso = new Date(expirationLocale);
    if (Number.isNaN(expirationIso.getTime())) {
      setErreur("Choisissez une date d’expiration valide.");
      return;
    }

    setEnregistrement(true);
    try {
      await creerInvitationScolaire({
        classe_id: classeId,
        email_invite: emailInvite.trim(),
        expire_le: expirationIso.toISOString(),
      });
      setEmail("");
      setExpiration(dateExpirationParDefaut());
      setStatut("Invitation envoyée. La liaison ne sera active qu’après acceptation par l’élève.");
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnregistrement(false);
    }
  }

  async function accepterInvitation(invitation: InvitationScolaire) {
    setInvitationActive(invitation.id);
    setErreur(null);
    setStatut("");
    try {
      await accepterInvitationScolaire(invitation.id);
      setStatut("Invitation acceptée. Votre liaison scolaire est maintenant active.");
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setInvitationActive(null);
    }
  }

  function ouvrirConfirmation(invitation: InvitationScolaire) {
    setInvitationAAnnuler(invitation);
    if (dialogueRef.current && !dialogueRef.current.open) {
      dialogueRef.current.showModal();
    }
  }

  async function annulerInvitation() {
    if (!invitationAAnnuler) return;
    const invitation = invitationAAnnuler;
    dialogueRef.current?.close();
    setInvitationActive(invitation.id);
    setErreur(null);
    setStatut("");
    try {
      await annulerInvitationScolaire(invitation.id);
      setStatut("Invitation annulée.");
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setInvitationActive(null);
    }
  }

  function ouvrirConfirmationRevocation(liaison: LiaisonScolaire) {
    setLiaisonARevoquer(liaison);
    if (dialogueRevocationRef.current && !dialogueRevocationRef.current.open) {
      dialogueRevocationRef.current.showModal();
    }
  }

  async function revoquerLiaison() {
    if (!liaisonARevoquer) return;
    const liaison = liaisonARevoquer;
    dialogueRevocationRef.current?.close();
    setLiaisonActive(liaison.id);
    setErreur(null);
    setStatut("");
    try {
      await revoquerLiaisonScolaire(liaison.id);
      setStatut(
        "Liaison scolaire révoquée. Les accès futurs du personnel sont suspendus.",
      );
      await chargerDonnees();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setLiaisonActive(null);
      setLiaisonARevoquer(null);
    }
  }

  return (
    <div className="space-y-8">
      {mode === "eleve" ? (
        <section
          aria-labelledby="school-consent-title"
          className="rounded-xl border border-indigo-200 bg-indigo-50 p-5"
        >
          <h2
            id="school-consent-title"
            className="text-lg font-semibold text-indigo-950"
          >
            Votre consentement reste nécessaire
          </h2>
          <p className="mt-2 text-sm leading-6 text-indigo-900">
            Une invitation ne donne aucun accès à vos données. La liaison ne
            devient active qu’après votre acceptation avec le compte dont
            l’adresse e-mail vérifiée correspond à l’invitation.
          </p>
        </section>
      ) : (
        <section
          aria-labelledby="create-school-invitation-title"
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2
            id="create-school-invitation-title"
            className="text-lg font-semibold text-slate-900"
          >
            Inviter un élève
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Choisissez une classe que vous êtes autorisé à gérer. L’accès
            scolaire ne sera activé qu’après le consentement de l’élève.
          </p>
          <form
            aria-labelledby="create-school-invitation-title"
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={soumettreInvitation}
          >
            <div className="sm:col-span-2">
              <label
                htmlFor="school-invitation-class"
                className="mb-1 block text-sm font-medium text-slate-800"
              >
                Classe
              </label>
              <select
                id="school-invitation-class"
                name="classe_id"
                required
                defaultValue=""
                className="min-h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              >
                <option value="" disabled>
                  Sélectionnez une classe
                </option>
                {classes.map((classe) => (
                  <option key={classe.id} value={classe.id}>
                    {classe.etablissement_nom} — {classe.nom} ({classe.niveau}
                    {classe.annee_scolaire ? `, ${classe.annee_scolaire}` : ""})
                  </option>
                ))}
              </select>
              {classes.length === 0 && !chargement && !erreur ? (
                <p className="mt-2 text-sm text-slate-600">
                  Aucune classe ne vous est actuellement attribuée pour la gestion.
                </p>
              ) : null}
            </div>
            <div>
              <label
                htmlFor="school-invitation-email"
                className="mb-1 block text-sm font-medium text-slate-800"
              >
                Adresse e-mail de l’élève
              </label>
              <input
                id="school-invitation-email"
                name="email_invite"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={320}
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              />
            </div>
            <div>
              <label
                htmlFor="school-invitation-expiration"
                className="mb-1 block text-sm font-medium text-slate-800"
              >
                Expiration de l’invitation (heure locale)
              </label>
              <input
                id="school-invitation-expiration"
                name="expire_le"
                type="datetime-local"
                min={versDateLocaleInput(new Date(Date.now() + 60_000))}
                required
                value={expiration}
                onChange={(event) => setExpiration(event.target.value)}
                className="min-h-12 w-full rounded-lg border border-slate-300 px-3 text-base text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
              />
              <p className="mt-1 text-xs text-slate-500">
                Par défaut, l’invitation expire dans 30 jours ; la date sera enregistrée en UTC.
              </p>
            </div>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={enregistrement}
                className="min-h-12 rounded-lg bg-indigo-700 px-5 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-wait disabled:opacity-60"
              >
                {enregistrement ? "Envoi en cours…" : "Envoyer l’invitation"}
              </button>
            </div>
          </form>
        </section>
      )}

      <section aria-labelledby="school-invitations-title">
        <div className="mb-4">
          <h2
            id="school-invitations-title"
            className="text-lg font-semibold text-slate-900"
          >
            {mode === "eleve" ? "Invitations reçues" : "Invitations en attente"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "eleve"
              ? "Vérifiez l’établissement et la classe avant d’accepter."
              : "Les invitations expirées ou déjà traitées ne sont pas affichées."}
          </p>
        </div>

        {chargement ? (
          <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Chargement des invitations…
          </p>
        ) : invitations.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Aucune invitation en attente.
          </p>
        ) : (
          <ul className="space-y-3">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <h3 className="font-semibold text-slate-900">
                    {invitation.etablissement_nom} — {invitation.classe_nom}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Adresse invitée : {invitation.email_invite}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    Expire le {afficherDateUtc(invitation.expire_le)}
                  </p>
                </div>
                {mode === "eleve" ? (
                  <button
                    type="button"
                    disabled={invitationActive === invitation.id}
                    onClick={() => void accepterInvitation(invitation)}
                    className="min-h-12 shrink-0 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white hover:bg-indigo-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {invitationActive === invitation.id
                      ? "Acceptation…"
                      : "Accepter l’invitation"}
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={invitationActive === invitation.id}
                    onClick={() => ouvrirConfirmation(invitation)}
                    aria-label={`Annuler l’invitation pour ${invitation.email_invite}, classe ${invitation.classe_nom}`}
                    className="min-h-12 shrink-0 rounded-lg border border-slate-400 px-4 py-2 font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    Annuler l’invitation
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="school-liaisons-title">
        <div className="mb-4">
          <h2
            id="school-liaisons-title"
            className="text-lg font-semibold text-slate-900"
          >
            {mode === "eleve"
              ? "Mes liaisons scolaires actives"
              : "Liaisons scolaires actives"}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {mode === "eleve"
              ? "Établissements avec lesquels votre dossier scolaire est actuellement synchronisé."
              : "Élèves actuellement rattachés à vos classes ou établissements."}
          </p>
        </div>

        {chargement ? (
          <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Chargement des liaisons…
          </p>
        ) : liaisons.length === 0 ? (
          <p className="rounded-lg border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Aucune liaison scolaire active.
          </p>
        ) : (
          <ul className="space-y-3">
            {liaisons.map((liaison) => (
              <li
                key={liaison.id}
                className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <h3 className="font-semibold text-slate-900">
                    {liaison.etablissement_nom}
                    {liaison.classe_nom ? ` — ${liaison.classe_nom}` : ""}
                  </h3>
                  {liaison.eleve_nom || liaison.eleve_prenom ? (
                    <p className="mt-1 text-sm text-slate-600">
                      Élève :{" "}
                      {[liaison.eleve_prenom, liaison.eleve_nom]
                        .filter(Boolean)
                        .join(" ")}
                    </p>
                  ) : null}
                  {liaison.date_debut ? (
                    <p className="mt-1 text-sm text-slate-600">
                      Active depuis le {liaison.date_debut}
                    </p>
                  ) : null}
                </div>
                {liaison.can_revoke ? (
                  <button
                    type="button"
                    disabled={liaisonActive === liaison.id}
                    onClick={() => ouvrirConfirmationRevocation(liaison)}
                    aria-label={`Révoquer la liaison avec ${liaison.etablissement_nom}${liaison.eleve_nom ? ` pour ${liaison.eleve_nom}` : ""}`}
                    className="min-h-12 shrink-0 rounded-lg border border-red-300 bg-white px-4 py-2 font-semibold text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {liaisonActive === liaison.id
                      ? "Révocation…"
                      : "Révoquer la liaison"}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900">
          {erreur}
        </p>
      ) : null}
      {statut ? (
        <p role="status" className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-950">
          {statut}
        </p>
      ) : null}

      {mode === "personnel" ? (
        <dialog
          ref={dialogueRef}
          className="school-cancel-dialog rounded-xl bg-white p-6 text-slate-900 shadow-xl"
          aria-labelledby="cancel-school-invitation-title"
          onClose={() => setInvitationAAnnuler(null)}
        >
          <h2
            id="cancel-school-invitation-title"
            className="text-lg font-semibold"
          >
            Annuler cette invitation ?
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            {invitationAAnnuler
              ? `L’invitation pour ${invitationAAnnuler.email_invite} dans la classe ${invitationAAnnuler.classe_nom} ne pourra plus être acceptée.`
              : ""}
          </p>
          <div className="mt-6 flex flex-wrap justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => dialogueRef.current?.close()}
              className="min-h-12 rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
            >
              Garder l’invitation
            </button>
            <button
              type="button"
              disabled={invitationActive !== null}
              onClick={() => void annulerInvitation()}
              className="min-h-12 rounded-lg bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-wait disabled:opacity-60"
            >
              Confirmer l’annulation
            </button>
          </div>
        </dialog>
      ) : null}

      <dialog
        ref={dialogueRevocationRef}
        className="school-cancel-dialog rounded-xl bg-white p-6 text-slate-900 shadow-xl"
        aria-labelledby="revoke-school-liaison-title"
        onClose={() => setLiaisonARevoquer(null)}
      >
        <h2
          id="revoke-school-liaison-title"
          className="text-lg font-semibold text-red-700"
        >
          Révoquer cette liaison scolaire ?
        </h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {liaisonARevoquer
            ? `La liaison avec ${liaisonARevoquer.etablissement_nom} sera désactivée. L'historique des notes passées est conservé, mais les accès futurs du personnel sont immédiatement coupés.`
            : ""}
        </p>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogueRevocationRef.current?.close()}
            className="min-h-12 rounded-lg border border-slate-300 px-4 py-2 font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-700"
          >
            Conserver la liaison
          </button>
          <button
            type="button"
            disabled={liaisonActive !== null}
            onClick={() => void revoquerLiaison()}
            className="min-h-12 rounded-lg bg-red-700 px-4 py-2 font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:cursor-wait disabled:opacity-60"
          >
            {liaisonActive ? "Révocation…" : "Confirmer la révocation"}
          </button>
        </div>
      </dialog>
    </div>
  );
}
