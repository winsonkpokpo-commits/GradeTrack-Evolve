"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeftRight } from "lucide-react";

import { boutonNeutre, boutonPrincipal } from "@/components/ui/boutons";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/langue/contexte";

const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

/** Google n'envoie qu'un nom complet : le prénom et le nom peuvent arriver inversés. */
export function MonNom({ id, prenom: prenomInitial, nom: nomInitial }: { id: string; prenom: string; nom: string }) {
  const t = useT();
  const router = useRouter();
  const [prenom, setPrenom] = useState(prenomInitial);
  const [nom, setNom] = useState(nomInitial);
  const [envoi, setEnvoi] = useState(false);
  const [message, setMessage] = useState<{ erreur: boolean; texte: string } | null>(null);

  async function enregistrer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const valeurs = { prenom: prenom.trim(), nom: nom.trim() };
    if (!valeurs.prenom || !valeurs.nom) {
      setMessage({ erreur: true, texte: t("Écrivez votre prénom et votre nom.") });
      return;
    }
    setEnvoi(true);
    setMessage(null);
    try {
      const { data, error } = await createClient().from("utilisateur").update(valeurs as never).eq("id", id).select("id");
      if (error || !data?.length) throw error ?? new Error(t("aucune ligne"));
      setMessage({ erreur: false, texte: t("C’est enregistré, {0}.", valeurs.prenom) });
      router.refresh();
    } catch {
      setMessage({ erreur: true, texte: t("Votre nom n’a pas été enregistré. Vérifiez votre connexion et réessayez.") });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section aria-labelledby="titre-mon-nom" className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <h2 className="text-2xl font-bold" id="titre-mon-nom">
        {t("Mon nom")}
      </h2>
      <p className="mt-1">{t("GradeTrack vous salue par votre prénom.")}</p>
      <form className="mt-4 space-y-4" onSubmit={(event) => void enregistrer(event)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            {t("Prénom")}
            <input
              autoComplete="given-name"
              className={champ}
              maxLength={100}
              onChange={(event) => setPrenom(event.target.value)}
              required
              value={prenom}
            />
          </label>
          <label className="grid gap-1.5 text-sm font-semibold text-slate-700">
            {t("Nom de famille")}
            <input
              autoComplete="family-name"
              className={champ}
              maxLength={100}
              onChange={(event) => setNom(event.target.value)}
              required
              value={nom}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className={boutonPrincipal} disabled={envoi} type="submit">
            {envoi ? t("Enregistrement…") : t("Enregistrer")}
          </button>
          <button
            className={boutonNeutre}
            onClick={() => {
              setPrenom(nom);
              setNom(prenom);
              setMessage(null);
            }}
            type="button"
          >
            <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
            {t("Inverser prénom et nom")}
          </button>
        </div>
        {message ? (
          <p
            className={`rounded-xl p-3 text-sm ${message.erreur ? "border border-red-200 bg-red-50 text-red-900" : "bg-sauge text-indigo-900"}`}
            role={message.erreur ? "alert" : "status"}
          >
            {message.texte}
          </p>
        ) : null}
      </form>
    </section>
  );
}
