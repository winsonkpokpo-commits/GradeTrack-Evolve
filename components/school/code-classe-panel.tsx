"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check, Copy, KeyRound } from "lucide-react";

import { AfficheClasse } from "@/components/school/affiche-classe";
import {
  deciderDemande,
  designerPrincipal,
  fermerCode,
  fetchCodeClasse,
  fetchDemandesClasse,
  fetchProfesseursClasse,
  formaterCode,
  renouvelerCode,
  type CodeClasse,
  type DemandeAValider,
  type ProfesseurClasse,
} from "@/lib/api/code-classe";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const bouton = "min-h-11 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
const secondaire = `${bouton} border border-slate-300 text-slate-800 hover:bg-slate-50`;
const principal = `${bouton} bg-indigo-900 text-white hover:bg-indigo-700`;

function messageErreur(t: Traducteur, erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : t("Une erreur inattendue est survenue.");
}

function nomComplet(t: Traducteur, personne: { nom: string | null; prenom: string | null }): string {
  return [personne.prenom, personne.nom].filter(Boolean).join(" ") || t("Nom non renseigné");
}

/**
 * Code de la classe et demandes d'entrée. À monter avec `key={classeId}` :
 * changer de classe repart d'un état vide.
 */
export function CodeClassePanel({
  classeId,
  classeNom,
  etablissementNom,
  isAdmin,
  onDemandes,
  onEleveAccepte,
}: {
  classeId: string;
  classeNom: string;
  etablissementNom: string;
  isAdmin: boolean;
  /** Nombre de demandes d'entrée en attente, à chaque changement. */
  onDemandes?: (nombre: number) => void;
  onEleveAccepte: () => void;
}) {
  const t = useT();
  const [acces, setAcces] = useState<CodeClasse | null>(null);
  const [demandes, setDemandes] = useState<DemandeAValider[]>([]);
  const [professeurs, setProfesseurs] = useState<ProfesseurClasse[]>([]);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState("");
  const [copie, setCopie] = useState("");
  const titre = useRef<HTMLHeadingElement>(null);
  const minuteur = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let actif = true;
    async function charger() {
      try {
        const code = await fetchCodeClasse(classeId);
        const [aValider, equipe] = await Promise.all([
          code.peut_valider ? fetchDemandesClasse(classeId) : Promise.resolve([]),
          isAdmin ? fetchProfesseursClasse(classeId) : Promise.resolve([]),
        ]);
        if (!actif) return;
        setAcces(code);
        setDemandes(aValider);
        setProfesseurs(equipe);
      } catch (cause) {
        if (actif) setErreur(messageErreur(t, cause));
      }
    }
    void charger();
    return () => {
      actif = false;
      clearTimeout(minuteur.current);
    };
  }, [classeId, isAdmin, t]);

  useEffect(() => {
    onDemandes?.(demandes.length);
  }, [demandes.length, onDemandes]);

  async function executer(action: () => Promise<string>) {
    setEnvoi(true);
    setErreur(null);
    setAnnonce("");
    try {
      setAnnonce(await action());
    } catch (cause) {
      setErreur(messageErreur(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function copier(code: string) {
    clearTimeout(minuteur.current);
    let message = t("Copié");
    try {
      await navigator.clipboard.writeText(formaterCode(code));
    } catch {
      message = t("Copie impossible : notez le code.");
    }
    setCopie(message);
    minuteur.current = setTimeout(() => setCopie(""), 3000);
  }

  const decider = (demande: DemandeAValider, accepter: boolean) =>
    executer(async () => {
      await deciderDemande(demande.id, accepter);
      setDemandes((liste) => liste.filter((d) => d.id !== demande.id));
      // Le bouton utilisé disparaît avec sa ligne : le focus revient au titre.
      titre.current?.focus();
      if (accepter) onEleveAccepte();
      return accepter
        ? t("{0} fait maintenant partie de la classe.", nomComplet(t, demande))
        : t("Demande de {0} refusée.", nomComplet(t, demande));
    });

  function enregistrerPrincipal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = String(new FormData(event.currentTarget).get("professeur_principal") ?? "") || null;
    void executer(async () => {
      await designerPrincipal(classeId, id);
      setProfesseurs((liste) => liste.map((p) => ({ ...p, est_principal: p.professeur_id === id })));
      return id ? t("Professeur principal enregistré.") : t("La classe n’a plus de professeur principal.");
    });
  }

  if (!acces && !erreur) return null;
  // Un professeur non principal n'a rien à faire ici tant qu'il n'y a pas de code.
  if (acces && !acces.peut_valider && !acces.code) return null;

  const principalActuel = professeurs.find((p) => p.est_principal)?.professeur_id ?? "";

  return (
    <section
      aria-labelledby="code-classe-titre"
      className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 sm:p-7"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-100 text-indigo-700">
          <KeyRound aria-hidden="true" className="h-5 w-5" />
        </span>
        <div>
          <h2 ref={titre} id="code-classe-titre" tabIndex={-1} className="text-2xl font-bold">
            {t("Code de la classe")}
          </h2>
          <p className="text-sm text-slate-600">
            {t("L’élève scanne le QR code, ou saisit le code dans « Mon école ». Il entre dans la classe après validation par l’administration ou le professeur principal.")}
          </p>
        </div>
      </div>

      <p role="status" className={annonce ? "text-sm font-medium text-emerald-800" : "sr-only"}>
        {t(annonce)}</p>
      {erreur ? (
        <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {t(erreur)}</p>
      ) : null}

      {acces ? (
        <div className="flex flex-wrap items-center gap-3">
          {acces.code ? (
            <>
              <strong className="rounded-xl bg-slate-100 px-4 py-2 font-mono text-2xl tracking-widest text-slate-950">
                {formaterCode(acces.code)}
              </strong>
              <button type="button" onClick={() => void copier(acces.code!)} className={`${secondaire} inline-flex items-center gap-2`}>
                {copie === "Copié" ? (
                  <Check aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <Copy aria-hidden="true" className="h-4 w-4" />
                )}
                {t("Copier le code")}
              </button>
              <span role="status" className="text-sm text-slate-700">
                {copie}
              </span>
              <AfficheClasse
                className={secondaire}
                classeNom={classeNom}
                code={acces.code}
                etablissementNom={etablissementNom}
              />
            </>
          ) : (
            <p className="text-sm text-slate-700">{t("Aucun code actif : personne ne peut demander à entrer.")}</p>
          )}
          {acces.peut_valider ? (
            <>
              <button
                type="button"
                disabled={envoi}
                className={acces.code ? secondaire : principal}
                onClick={() =>
                  void executer(async () => {
                    const remplace = Boolean(acces.code);
                    setAcces(await renouvelerCode(classeId));
                    return remplace ? t("Nouveau code créé. L’ancien ne fonctionne plus.") : t("Code créé.");
                  })
                }
              >
                {acces.code ? t("Changer le code") : t("Créer un code")}
              </button>
              {acces.code ? (
                <button
                  type="button"
                  disabled={envoi}
                  className={secondaire}
                  onClick={() =>
                    void executer(async () => {
                      await fermerCode(classeId);
                      setAcces({ ...acces, code: null });
                      titre.current?.focus();
                      return t("Code fermé. Les demandes déjà reçues restent à traiter.");
                    })
                  }
                >
                  {t("Fermer le code")}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      {demandes.length > 0 ? (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{t("Demandes à valider ({0})", demandes.length)}</h3>
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {demandes.map((demande) => (
              <li key={demande.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold text-slate-900">{nomComplet(t, demande)}</p>
                  <p className="break-words text-slate-600">{demande.email}</p>
                  {typeof demande.sur_liste === "boolean" ? (
                    <p className={demande.sur_liste ? "font-medium text-emerald-800" : "font-medium text-amber-900"}>
                      {demande.sur_liste ? t("Nom présent sur la liste de la classe") : t("Nom absent de la liste de la classe")}
                    </p>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button type="button" disabled={envoi} onClick={() => void decider(demande, true)} className={principal}>
                    {t("Accepter")}{" "}<span className="sr-only">{nomComplet(t, demande)}</span>
                  </button>
                  <button type="button" disabled={envoi} onClick={() => void decider(demande, false)} className={secondaire}>
                    {t("Refuser")}{" "}<span className="sr-only">{nomComplet(t, demande)}</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {isAdmin && professeurs.length > 0 ? (
        <form onSubmit={enregistrerPrincipal} className="flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4">
          <div className="min-w-0 flex-1 sm:max-w-sm">
            <label htmlFor="professeur-principal" className="mb-1.5 block text-sm font-medium text-slate-700">
              {t("Professeur principal")}
            </label>
            <select
              key={principalActuel}
              id="professeur-principal"
              name="professeur_principal"
              defaultValue={principalActuel}
              className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900"
            >
              <option value="">{t("Aucun")}</option>
              {professeurs.map((p) => (
                <option key={p.professeur_id} value={p.professeur_id}>
                  {nomComplet(t, p)}
                  {p.specialite ? ` (${p.specialite})` : ""}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" disabled={envoi} className={secondaire}>
            {t("Enregistrer le professeur principal")}
          </button>
        </form>
      ) : null}
    </section>
  );
}
