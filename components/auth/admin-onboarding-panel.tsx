"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import {
  creerEtablissementAdmin,
  demanderAccesAdmin,
  fetchMesDemandesAdmin,
  rechercherEtablissementsAdmin,
  type DemandeAdmin,
  type EtablissementDisponible,
} from "@/lib/api/admin-onboarding";

function messageErreur(erreur: unknown): string {
  return erreur instanceof Error
    ? erreur.message
    : "Une erreur inattendue est survenue. Réessayez.";
}

export function AdminOnboardingPanel() {
  const router = useRouter();
  const [parcours, setParcours] = useState<"creer" | "rejoindre">("creer");
  const [recherche, setRecherche] = useState("");
  const [etablissements, setEtablissements] = useState<EtablissementDisponible[]>([]);
  const [etablissementId, setEtablissementId] = useState("");
  const [demandes, setDemandes] = useState<DemandeAdmin[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function chargerDemandes() {
    try {
      setDemandes(await fetchMesDemandesAdmin());
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }

  useEffect(() => {
    void chargerDemandes();
  }, []);

  async function chercher(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setEtablissements([]);
    setEtablissementId("");
    try {
      setEtablissements(await rechercherEtablissementsAdmin(recherche.trim()));
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }

  async function creerEtablissement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setErreur(null);
    setEnvoi(true);
    const form = new FormData(event.currentTarget);
    try {
      await creerEtablissementAdmin({
        nom: String(form.get("nom_etablissement") ?? "").trim(),
        ville: String(form.get("ville") ?? "").trim(),
        type_etablissement: String(form.get("type_etablissement") ?? "college"),
        nom_classe: String(form.get("nom_classe") ?? "").trim(),
        niveau_classe: String(form.get("niveau_classe") ?? "").trim(),
        annee_scolaire: String(form.get("annee_scolaire") ?? "").trim() || null,
      });
      router.push("/administration");
      router.refresh();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function demanderAcces(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!etablissementId) {
      setErreur("Sélectionnez un établissement dans les résultats.");
      return;
    }
    setErreur(null);
    setEnvoi(true);
    try {
      await demanderAccesAdmin(etablissementId);
      setMessage("Demande envoyée. L’administration de l’établissement doit l’approuver.");
      await chargerDemandes();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <div className="space-y-6">
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold text-slate-900">
          Comment souhaitez-vous rejoindre GradeTrack ?
        </legend>
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4">
          <input
            type="radio"
            name="parcours_admin"
            value="creer"
            checked={parcours === "creer"}
            onChange={() => setParcours("creer")}
            className="mt-1 accent-indigo-700"
          />
          <span>
            <span className="block font-medium text-slate-900">Créer une école</span>
            <span className="block text-sm text-slate-600">
              Vous devenez son administrateur et créez sa première classe.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4">
          <input
            type="radio"
            name="parcours_admin"
            value="rejoindre"
            checked={parcours === "rejoindre"}
            onChange={() => setParcours("rejoindre")}
            className="mt-1 accent-indigo-700"
          />
          <span>
            <span className="block font-medium text-slate-900">
              Demander l’accès à une école existante
            </span>
            <span className="block text-sm text-slate-600">
              Un administrateur actuel devra approuver votre demande.
            </span>
          </span>
        </label>
      </fieldset>

      {parcours === "creer" ? (
        <form
          aria-labelledby="create-establishment-title"
          className="space-y-4"
          onSubmit={creerEtablissement}
        >
          <h2 id="create-establishment-title" className="sr-only">
            Créer un établissement et sa première classe
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="nom-etablissement" className="mb-1 block text-sm font-medium">
                Nom de l’établissement
              </label>
              <input id="nom-etablissement" name="nom_etablissement" required minLength={2} maxLength={160} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label htmlFor="ville-etablissement" className="mb-1 block text-sm font-medium">
                Ville
              </label>
              <input id="ville-etablissement" name="ville" autoComplete="address-level2" required minLength={2} maxLength={120} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label htmlFor="type-etablissement" className="mb-1 block text-sm font-medium">
                Type d’établissement
              </label>
              <select id="type-etablissement" name="type_etablissement" defaultValue="college" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="primaire">École primaire</option>
                <option value="college">Collège</option>
                <option value="lycee">Lycée</option>
                <option value="universite">Université</option>
              </select>
            </div>
            <div>
              <label htmlFor="nom-classe" className="mb-1 block text-sm font-medium">
                Première classe
              </label>
              <input id="nom-classe" name="nom_classe" required maxLength={80} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label htmlFor="niveau-classe" className="mb-1 block text-sm font-medium">
                Niveau
              </label>
              <input id="niveau-classe" name="niveau_classe" required maxLength={80} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
            <div>
              <label htmlFor="annee-scolaire" className="mb-1 block text-sm font-medium">
                Année scolaire (facultatif)
              </label>
              <input id="annee-scolaire" name="annee_scolaire" maxLength={20} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
            </div>
          </div>
          <button type="submit" disabled={envoi} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
            {envoi ? "Création…" : "Créer l’établissement"}
          </button>
        </form>
      ) : (
        <div className="space-y-4">
          <search>
            <form
              aria-labelledby="search-establishment-title"
              onSubmit={chercher}
              className="flex flex-wrap gap-3"
            >
              <h2 id="search-establishment-title" className="sr-only">
                Rechercher un établissement
              </h2>
              <label htmlFor="recherche-etablissement" className="sr-only">
                Rechercher par nom ou ville
              </label>
              <input
                id="recherche-etablissement"
                type="search"
                value={recherche}
                onChange={(event) => setRecherche(event.target.value)}
                required
                minLength={2}
                placeholder="Nom de l’école ou ville"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2"
              />
              <button type="submit" className="rounded-lg border border-slate-300 px-4 py-2 font-medium">
                Rechercher
              </button>
            </form>
          </search>
          {etablissements.length ? (
            <form
              aria-labelledby="request-establishment-title"
              onSubmit={demanderAcces}
              className="space-y-3"
            >
              <h2 id="request-establishment-title" className="sr-only">
                Demander l’accès à l’établissement sélectionné
              </h2>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Résultats</legend>
                {etablissements.map((etablissement) => (
                  <label key={etablissement.id} className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                    <input
                      type="radio"
                      name="etablissement_id"
                      value={etablissement.id}
                      checked={etablissementId === etablissement.id}
                      onChange={() => setEtablissementId(etablissement.id)}
                      required
                    />
                    <span>{etablissement.nom} — {etablissement.ville}</span>
                  </label>
                ))}
              </fieldset>
              <button type="submit" disabled={envoi} className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-60">
                Envoyer la demande d’accès
              </button>
            </form>
          ) : null}
          {demandes.length ? (
            <section aria-labelledby="admin-request-status-title" className="rounded-lg border border-slate-200 p-4">
              <h2 id="admin-request-status-title" className="font-semibold">Mes demandes</h2>
              <ul className="mt-2 space-y-2 text-sm text-slate-700">
                {demandes.map((demande) => (
                  <li key={demande.id}>
                    {demande.etablissement_nom} — {demande.ville} : {demande.statut}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}

      {erreur ? <p role="alert" className="text-sm text-red-700">{erreur}</p> : null}
      {message ? <p role="status" className="text-sm text-emerald-700">{message}</p> : null}
      <p className="rounded-lg bg-indigo-50 p-4 text-sm leading-6 text-indigo-950">
        Le rôle admin ne donne pas accès aux résultats des élèves. Cet accès ne
        s’ouvre qu’après leur acceptation explicite d’une invitation scolaire.
      </p>
    </div>
  );
}
