"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, Lock, Printer, Send } from "lucide-react";

import { DialogueBulletins, type BulletinIllustre } from "@/components/school/bulletin-imprimable";
import {
  cloturerPeriode,
  enregistrerAppreciation,
  enregistrerConseil,
  fetchBulletins,
  publierBulletins,
  reglerBulletins,
  rouvrirPeriode,
  type BulletinEleve,
  type BulletinsClasse,
  type ConseilEleve,
} from "@/lib/api/bulletins";
import type { TrimestreClasse } from "@/lib/api/ecole";
import { fetchFichesClasse } from "@/lib/api/fiches";
import { fetchMoyennesClasse, type AnomalieMoyenne } from "@/lib/api/moyennes";
import { DECISIONS, DISTINCTIONS, nomBulletin, SANCTIONS } from "@/lib/classe/bulletin";
import { afficherMoyenne, afficherRang, decrireAnomalie, periodeEnCours, sousLeSeuil } from "@/lib/classe/moyennes";

const carte = "rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card";
const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 disabled:bg-slate-100";
const principal =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60";
const secondaire =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";

const ACTIONS = {
  cloture: "Période clôturée",
  reouverture: "Période rouverte",
  publication: "Bulletins publiés",
  retrait: "Bulletins retirés aux familles",
} as const;

const jour = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { dateStyle: "long" });
const message = (cause: unknown) =>
  cause instanceof Error ? cause.message : "Une erreur inattendue est survenue.";

function conseilActuel({ inscription_id, contenu, distinction_choisie, heures_saisies }: BulletinEleve): ConseilEleve {
  return {
    inscription_id,
    appreciation: contenu.appreciation,
    distinction: distinction_choisie,
    sanction: contenu.sanction,
    decision: contenu.decision,
    // Jamais la valeur calculée : elle cesserait de suivre les appels.
    heures_absence: heures_saisies,
  };
}

/** Bulletins d'une classe : appréciations, conseil, clôture, publication et impression. */
export function BulletinsPanel({
  classeId,
  trimestres,
  lectureSeule = false,
  onSaisir,
}: {
  classeId: string;
  trimestres: TrimestreClasse[];
  lectureSeule?: boolean;
  /** Ouvre l'onglet de saisie des notes. */
  onSaisir?: () => void;
}) {
  const id = useId();
  const [choix, setChoix] = useState("");
  const parDate = [...trimestres].sort((a, b) => (a.date_debut ?? "9999").localeCompare(b.date_debut ?? "9999"));
  const enCours = periodeEnCours(parDate, new Date().toISOString().slice(0, 10));
  const trimestreId = choix || parDate[(enCours ?? 1) - 1]?.id || "";

  if (!trimestreId) {
    return (
      <p className={`${carte} text-sm text-slate-700`}>
        Pas encore de période dans cette classe. La direction les crée avec l’année scolaire.
      </p>
    );
  }
  return (
    <div className="space-y-6">
      <div className="sm:max-w-xs">
        <label className={etiquette} htmlFor={`${id}-periode`}>
          Période
        </label>
        <select
          className={champ}
          id={`${id}-periode`}
          onChange={(event) => setChoix(event.target.value)}
          value={trimestreId}
        >
          {parDate.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nom}
            </option>
          ))}
        </select>
      </div>
      <Periode
        classeId={classeId}
        key={trimestreId}
        lectureSeule={lectureSeule}
        onSaisir={onSaisir}
        trimestreId={trimestreId}
      />
    </div>
  );
}

type Dialogue = "cloture" | "reouverture" | "publication" | "retrait";

function Periode({
  classeId,
  trimestreId,
  lectureSeule,
  onSaisir,
}: {
  classeId: string;
  trimestreId: string;
  lectureSeule: boolean;
  onSaisir?: () => void;
}) {
  const [donnees, setDonnees] = useState<BulletinsClasse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalieMoyenne[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [apercu, setApercu] = useState<BulletinIllustre[] | null>(null);
  const [conseil, setConseil] = useState<number | null>(null);
  const actif = useRef(true);

  const charger = useCallback(async () => {
    const lues = await fetchBulletins(classeId, trimestreId);
    if (actif.current) setDonnees(lues);
    return lues;
  }, [classeId, trimestreId]);

  const demarrer = useCallback(() => {
    setErreur(null);
    charger()
      .then(async (lues) => {
        const rang = lues.eleves[0]?.contenu.periode.rang;
        if (lues.close_le || !rang) return;
        const moyennes = await fetchMoyennesClasse(classeId, rang);
        if (actif.current) setAnomalies(moyennes.anomalies);
      })
      .catch((cause) => actif.current && setErreur(message(cause)));
  }, [charger, classeId]);

  useEffect(() => {
    actif.current = true;
    demarrer();
    return () => {
      actif.current = false;
    };
  }, [demarrer]);

  /** Exécute puis relit : l'écran montre toujours ce qui est enregistré. */
  async function agir(action: () => Promise<unknown>, confirmation: string | null): Promise<boolean> {
    setEnvoi(true);
    setErreur(null);
    setStatut(null);
    try {
      await action();
      await charger();
      setStatut(confirmation);
      return true;
    } catch (cause) {
      setErreur(message(cause));
      return false;
    } finally {
      setEnvoi(false);
    }
  }

  async function ouvrir(inscriptions?: string) {
    setErreur(null);
    setEnvoi(true);
    try {
      // Relecture : les appréciations viennent peut-être d'être modifiées.
      // Sans les images, les bulletins s'affichent quand même.
      const [{ eleves }, fiches] = await Promise.all([charger(), fetchFichesClasse(classeId).catch(() => null)]);
      const photos = new Map(fiches?.eleves.map((f) => [f.inscription_id, f.photo]));
      const choisis = eleves.filter((e) =>
        inscriptions ? e.inscription_id === inscriptions : e.contenu.moyenne !== null,
      );
      if (choisis.length) {
        setApercu(
          choisis.map((e) => ({ contenu: e.contenu, logo: fiches?.logo, photo: photos.get(e.inscription_id) })),
        );
      }
    } catch (cause) {
      setErreur(message(cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (!donnees) {
    return erreur ? (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
        <p>{erreur}</p>
        <button className={`${secondaire} mt-3`} onClick={demarrer} type="button">
          Réessayer
        </button>
      </div>
    ) : (
      <p className="text-sm text-slate-600" role="status">
        Préparation des bulletins…
      </p>
    );
  }

  const { eleves, droits, reglages, close_le: closeLe, publiee_le: publieeLe } = donnees;
  const modifiable = !lectureSeule && !closeLe;
  const direction = droits.cloturer && !lectureSeule;
  const sansMoyenne = eleves.filter((e) => e.contenu.moyenne === null).length;
  const proposes = donnees.derniere
    ? eleves.filter(
        ({ contenu: c }) =>
          !c.decision &&
          c.annuelle?.etat === "complete" &&
          c.annuelle.moyenne !== null &&
          !sousLeSeuil(c.annuelle.moyenne, reglages.passage),
      )
    : [];
  const mesMatieres = (eleves[0]?.contenu.matieres ?? []).filter((m) => droits.matieres.includes(m.matiere_id));

  return (
    <>
      <section className={carte}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              {closeLe ? <Lock aria-hidden="true" className="h-4 w-4" /> : null}
              {publieeLe ? "Bulletins publiés" : closeLe ? "Période clôturée" : "Bulletins en préparation"}
            </h2>
            <p className="mt-1 max-w-prose text-sm text-slate-700">
              {publieeLe
                ? `Les élèves et leurs parents les voient depuis le ${jour(publieeLe)}.`
                : closeLe
                  ? `Clôturée le ${jour(closeLe)} : notes et bulletins ne changent plus. Les familles ne voient encore rien.`
                  : "Moyennes, rangs, appréciations et distinctions se remplissent seuls. Ajustez seulement ce que vous voulez changer."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              className={secondaire}
              disabled={envoi || eleves.length === sansMoyenne}
              onClick={() => void ouvrir()}
              type="button"
            >
              <Printer aria-hidden="true" className="h-4 w-4" />
              Imprimer la classe
            </button>
            {direction && !closeLe ? (
              <button
                className={principal}
                disabled={envoi || eleves.length === sansMoyenne || anomalies.length > 0}
                onClick={() => setDialogue("cloture")}
                type="button"
              >
                <Lock aria-hidden="true" className="h-4 w-4" />
                Clôturer la période
              </button>
            ) : null}
            {direction && closeLe ? (
              <>
                <button className={secondaire} disabled={envoi} onClick={() => setDialogue("reouverture")} type="button">
                  Rouvrir
                </button>
                {publieeLe ? (
                  <button className={secondaire} disabled={envoi} onClick={() => setDialogue("retrait")} type="button">
                    Retirer aux familles
                  </button>
                ) : (
                  <button className={principal} disabled={envoi} onClick={() => setDialogue("publication")} type="button">
                    <Send aria-hidden="true" className="h-4 w-4" />
                    Publier aux familles
                  </button>
                )}
              </>
            ) : null}
          </div>
        </div>
        <p className="mt-3 text-sm font-medium text-emerald-800 empty:hidden" role="status">
          {statut}
        </p>
        {erreur ? (
          <p className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">
            {erreur}
          </p>
        ) : null}
      </section>

      {!closeLe && anomalies.length > 0 ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />À compléter avant la clôture (
            {anomalies.length})
          </h3>
          <ul className="mt-2 space-y-1 text-sm">
            {anomalies.map((a) => (
              <li key={a.matiere_id}>
                <strong className="font-semibold">{a.matiere}</strong> : {decrireAnomalie(a)}
              </li>
            ))}
          </ul>
          {onSaisir ? (
            <button className={`${secondaire} mt-3`} onClick={onSaisir} type="button">
              Ouvrir les évaluations
            </button>
          ) : null}
        </section>
      ) : null}

      <section className={carte}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-slate-900" id={`bulletins-${trimestreId}`}>
            Élèves et conseil de classe
          </h3>
          {modifiable && droits.conseil && proposes.length > 0 ? (
            <button
              className={secondaire}
              disabled={envoi}
              onClick={() =>
                void agir(
                  () =>
                    enregistrerConseil(
                      classeId,
                      trimestreId,
                      proposes.map((e) => ({ ...conseilActuel(e), decision: "passe" as const })),
                    ),
                  `${proposes.length} passage(s) validé(s).`,
                )
              }
              type="button"
            >
              Valider le passage des {proposes.length} élève(s) à {afficherMoyenne(reglages.passage)} ou plus
            </button>
          ) : null}
        </div>
        {eleves.length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">Aucun élève dans cette classe pour l’instant.</p>
        ) : (
          <div
            aria-labelledby={`bulletins-${trimestreId}`}
            className="tableau-classes mt-4 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            role="region"
            tabIndex={0}
          >
            <table>
              <caption className="sr-only">Résultat et décisions du conseil pour chaque élève</caption>
              <thead>
                <tr>
                  <th scope="col">Élève</th>
                  <th scope="col">Moyenne</th>
                  <th scope="col">Rang</th>
                  <th scope="col">Conseil</th>
                  {donnees.derniere ? <th scope="col">Année</th> : null}
                  <th scope="col">Bulletin</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {eleves.map(({ inscription_id, contenu: c }, i) => {
                  const nom = nomBulletin(c);
                  const mentions = [
                    c.distinction && DISTINCTIONS[c.distinction],
                    c.sanction && SANCTIONS[c.sanction],
                  ].filter(Boolean);
                  return (
                    <tr key={inscription_id}>
                      <th scope="row">{nom}</th>
                      <td data-label="Moyenne">
                        {afficherMoyenne(c.moyenne)}
                        {c.etat === "provisoire" ? " (provisoire)" : ""}
                      </td>
                      <td data-label="Rang">{afficherRang(c.rang, c.ex_aequo)}</td>
                      <td data-label="Conseil">{mentions.join(", ") || "—"}</td>
                      {donnees.derniere ? (
                        <td data-label="Année">
                          {afficherMoyenne(c.annuelle?.moyenne)}
                          {c.decision ? ` · ${DECISIONS[c.decision]}` : ""}
                        </td>
                      ) : null}
                      <td data-label="Bulletin">
                        <div className="flex flex-wrap gap-2">
                          {modifiable && droits.conseil ? (
                            <button
                              aria-label={`Conseil de classe : ${nom}`}
                              className={secondaire}
                              onClick={() => setConseil(i)}
                              type="button"
                            >
                              Conseil
                            </button>
                          ) : null}
                          <button
                            aria-label={`Voir le bulletin de ${nom}`}
                            className={secondaire}
                            disabled={envoi}
                            onClick={() => void ouvrir(inscription_id)}
                            type="button"
                          >
                            Voir
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modifiable && mesMatieres.length > 0 ? (
        <Appreciations
          classeId={classeId}
          eleves={eleves}
          matieres={mesMatieres}
          onEnregistree={(inscription, matiere, texte) =>
            setDonnees((avant) =>
              avant && {
                ...avant,
                eleves: avant.eleves.map((e) =>
                  e.inscription_id !== inscription
                    ? e
                    : {
                        ...e,
                        contenu: {
                          ...e.contenu,
                          matieres: e.contenu.matieres.map((m) =>
                            m.matiere_id === matiere
                              ? { ...m, appreciation_saisie: texte || null, appreciation: texte || null }
                              : m,
                          ),
                        },
                      },
                ),
              },
            )
          }
          trimestreId={trimestreId}
        />
      ) : null}

      {direction ? <Reglages agir={agir} envoi={envoi} reglages={reglages} /> : null}

      {donnees.journal.length > 0 ? (
        <details className={carte}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">Historique</summary>
          <ul className="mt-3 space-y-1.5 text-sm text-slate-700">
            {donnees.journal.map((j, i) => (
              <li key={i}>
                {jour(j.cree_le)} : {ACTIONS[j.action]}
                {j.auteur ? ` par ${j.auteur}` : ""}
                {j.motif ? ` (${j.motif})` : ""}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {apercu ? <DialogueBulletins bulletins={apercu} onFermer={() => setApercu(null)} /> : null}
      {dialogue ? (
        <Confirmation
          envoi={envoi}
          onFermer={() => setDialogue(null)}
          onValider={async (motif) => {
            const [action, confirmation] = {
              cloture: [() => cloturerPeriode(classeId, trimestreId), "Période clôturée."],
              reouverture: [() => rouvrirPeriode(classeId, trimestreId, motif), "Période rouverte."],
              publication: [() => publierBulletins(classeId, trimestreId, true), "Bulletins publiés aux familles."],
              retrait: [() => publierBulletins(classeId, trimestreId, false), "Bulletins retirés aux familles."],
            }[dialogue] as [() => Promise<void>, string];
            setDialogue(null);
            await agir(action, confirmation);
          }}
          sansMoyenne={sansMoyenne}
          type={dialogue}
        />
      ) : null}
      {conseil !== null && eleves[conseil] ? (
        <Conseil
          derniere={donnees.derniere}
          eleve={eleves[conseil]}
          envoi={envoi}
          erreur={erreur}
          key={eleves[conseil].inscription_id}
          onEnregistrer={async (ligne, suivant) => {
            const ok = await agir(() => enregistrerConseil(classeId, trimestreId, [ligne]), "Conseil enregistré.");
            if (ok) setConseil(suivant && conseil + 1 < eleves.length ? conseil + 1 : null);
          }}
          onFermer={() => setConseil(null)}
          passage={reglages.passage}
          resteUnSuivant={conseil + 1 < eleves.length}
        />
      ) : null}
    </>
  );
}

function Modale({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: ReactNode }) {
  const id = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      aria-labelledby={id}
      className="modern-dialog m-auto max-h-[calc(100dvh-2rem)] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl"
      onClose={onFermer}
      ref={ref}
    >
      <h2 className="text-lg font-semibold" id={id}>
        {titre}
      </h2>
      {children}
    </dialog>
  );
}

const CONFIRMATIONS: Record<Dialogue, { titre: string; texte: string; bouton: string }> = {
  cloture: {
    titre: "Clôturer cette période ?",
    texte:
      "Les notes, les coefficients, les appréciations et les décisions ne pourront plus changer. Vous pourrez rouvrir la période en indiquant un motif.",
    bouton: "Clôturer",
  },
  reouverture: {
    titre: "Rouvrir cette période ?",
    texte:
      "Les bulletins actuels sont annulés et disparaissent chez les familles. Ils seront recalculés à la prochaine clôture.",
    bouton: "Rouvrir",
  },
  publication: {
    titre: "Publier les bulletins ?",
    texte: "Chaque élève et ses parents liés verront son bulletin.",
    bouton: "Publier",
  },
  retrait: {
    titre: "Retirer les bulletins ?",
    texte: "Les familles ne les verront plus. Vous pourrez les publier de nouveau.",
    bouton: "Retirer",
  },
};

function Confirmation({
  type,
  sansMoyenne,
  envoi,
  onValider,
  onFermer,
}: {
  type: Dialogue;
  sansMoyenne: number;
  envoi: boolean;
  onValider: (motif: string) => void;
  onFermer: () => void;
}) {
  const id = useId();
  const { titre, texte, bouton } = CONFIRMATIONS[type];
  return (
    <Modale onFermer={onFermer} titre={titre}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onValider(String(new FormData(event.currentTarget).get("motif") ?? "").trim());
        }}
      >
        <p className="mt-2 text-sm text-slate-700">{texte}</p>
        {type === "cloture" && sansMoyenne > 0 ? (
          <p className="mt-2 text-sm font-medium text-amber-900">
            {sansMoyenne} élève(s) sans moyenne n’auront pas de bulletin.
          </p>
        ) : null}
        {type === "reouverture" ? (
          <div className="mt-4">
            <label className={etiquette} htmlFor={id}>
              Motif (obligatoire)
            </label>
            <input className={champ} id={id} maxLength={200} minLength={3} name="motif" required />
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button className={secondaire} onClick={onFermer} type="button">
            Annuler
          </button>
          <button className={principal} disabled={envoi} type="submit">
            {bouton}
          </button>
        </div>
      </form>
    </Modale>
  );
}

function Choix({
  label,
  name,
  valeur,
  vide,
  options,
}: {
  label: string;
  name: string;
  valeur: string | null;
  vide: string;
  options: Record<string, string>;
}) {
  const id = useId();
  return (
    <div>
      <label className={etiquette} htmlFor={id}>
        {label}
      </label>
      <select className={champ} defaultValue={valeur ?? ""} id={id} name={name}>
        <option value="">{vide}</option>
        {Object.entries(options).map(([cle, texte]) => (
          <option key={cle} value={cle}>
            {texte}
          </option>
        ))}
      </select>
    </div>
  );
}

function Conseil({
  eleve,
  derniere,
  passage,
  envoi,
  erreur,
  resteUnSuivant,
  onEnregistrer,
  onFermer,
}: {
  eleve: BulletinEleve;
  derniere: boolean;
  passage: number;
  envoi: boolean;
  erreur: string | null;
  resteUnSuivant: boolean;
  onEnregistrer: (ligne: ConseilEleve, suivant: boolean) => void;
  onFermer: () => void;
}) {
  const id = useId();
  const c = eleve.contenu;
  const annuelle = c.annuelle?.moyenne ?? null;

  function soumettre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const bouton = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const f = new FormData(event.currentTarget);
    const texte = (nom: string) => String(f.get(nom) ?? "").trim() || null;
    const heures = texte("heures");
    onEnregistrer(
      {
        inscription_id: eleve.inscription_id,
        appreciation: texte("appreciation"),
        distinction: texte("distinction") as ConseilEleve["distinction"],
        sanction: texte("sanction") as ConseilEleve["sanction"],
        decision: derniere ? (texte("decision") as ConseilEleve["decision"]) : c.decision,
        heures_absence: heures === null ? null : Number(heures),
      },
      bouton?.value === "suivant",
    );
  }

  return (
    <Modale onFermer={onFermer} titre={nomBulletin(c)}>
      <p className="mt-1 text-sm tabular-nums text-slate-700">
        Moyenne {afficherMoyenne(c.moyenne)} · rang {afficherRang(c.rang, c.ex_aequo)}
        {annuelle !== null ? ` · année ${afficherMoyenne(annuelle)}` : ""}
      </p>
      <form className="mt-4 space-y-4" onSubmit={soumettre}>
        <Choix
          label="Distinction"
          name="distinction"
          options={{ aucune: "Aucune", ...DISTINCTIONS }}
          valeur={eleve.distinction_choisie}
          vide={
            eleve.distinction_choisie === null && c.distinction
              ? `Automatique : ${DISTINCTIONS[c.distinction]}`
              : "Automatique, selon la moyenne"
          }
        />
        <Choix label="Sanction" name="sanction" options={SANCTIONS} valeur={c.sanction} vide="Aucune" />
        {derniere ? (
          <div>
            <Choix
              label="Décision de fin d’année"
              name="decision"
              options={DECISIONS}
              valeur={c.decision}
              vide="À décider"
            />
            {annuelle !== null ? (
              <p className="mt-1 text-sm text-slate-600">
                {sousLeSeuil(annuelle, passage)
                  ? `Sous la moyenne de passage (${afficherMoyenne(passage)}).`
                  : `Atteint la moyenne de passage (${afficherMoyenne(passage)}).`}
              </p>
            ) : null}
          </div>
        ) : null}
        <div>
          <label className={etiquette} htmlFor={`${id}-heures`}>
            Heures d’absence (facultatif)
          </label>
          <input
            className={`${champ} placeholder:text-slate-600`}
            defaultValue={eleve.heures_saisies ?? ""}
            id={`${id}-heures`}
            inputMode="numeric"
            max={999}
            min={0}
            name="heures"
            placeholder={
              eleve.heures_saisies === null && c.heures_absence !== null ? `Automatique : ${c.heures_absence}` : undefined
            }
            type="number"
          />
        </div>
        <div>
          <label className={etiquette} htmlFor={`${id}-appreciation`}>
            Appréciation du conseil (facultatif)
          </label>
          <textarea
            className={champ}
            defaultValue={c.appreciation ?? ""}
            id={`${id}-appreciation`}
            maxLength={400}
            name="appreciation"
            rows={3}
          />
        </div>
        {erreur ? (
          <p className="text-sm font-medium text-rose-800" role="alert">
            {erreur}
          </p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button className={secondaire} onClick={onFermer} type="button">
            Annuler
          </button>
          <button className={resteUnSuivant ? secondaire : principal} disabled={envoi} type="submit" value="fin">
            Enregistrer
          </button>
          {resteUnSuivant ? (
            <button className={principal} disabled={envoi} type="submit" value="suivant">
              Enregistrer et suivant
            </button>
          ) : null}
        </div>
      </form>
    </Modale>
  );
}

function Appreciations({
  classeId,
  trimestreId,
  eleves,
  matieres,
  onEnregistree,
}: {
  classeId: string;
  trimestreId: string;
  eleves: BulletinEleve[];
  matieres: { matiere_id: string; nom: string }[];
  onEnregistree: (inscription: string, matiere: string, texte: string) => void;
}) {
  const id = useId();
  const [matiereId, setMatiereId] = useState(matieres[0].matiere_id);
  return (
    <section className={carte}>
      <h3 className="text-sm font-semibold text-slate-900">Appréciations</h3>
      <p className="mt-1 max-w-prose text-sm text-slate-700">
        Un champ vide garde l’appréciation automatique, tirée de la moyenne. Votre texte s’enregistre dès que vous
        quittez le champ.
      </p>
      {matieres.length > 1 ? (
        <div className="mt-3 sm:max-w-xs">
          <label className={etiquette} htmlFor={`${id}-matiere`}>
            Matière
          </label>
          <select
            className={champ}
            id={`${id}-matiere`}
            onChange={(event) => setMatiereId(event.target.value)}
            value={matiereId}
          >
            {matieres.map((m) => (
              <option key={m.matiere_id} value={m.matiere_id}>
                {m.nom}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="mt-2 text-sm font-medium text-slate-900">{matieres[0].nom}</p>
      )}
      <ul className="mt-4 space-y-4">
        {eleves.map((eleve) => (
          <LigneAppreciation
            eleve={eleve}
            key={`${matiereId}-${eleve.inscription_id}`}
            matiereId={matiereId}
            onEnregistrer={async (texte) => {
              await enregistrerAppreciation(classeId, trimestreId, matiereId, {
                inscription_id: eleve.inscription_id,
                texte,
              });
              onEnregistree(eleve.inscription_id, matiereId, texte);
            }}
          />
        ))}
      </ul>
    </section>
  );
}

function LigneAppreciation({
  eleve,
  matiereId,
  onEnregistrer,
}: {
  eleve: BulletinEleve;
  matiereId: string;
  onEnregistrer: (texte: string) => Promise<void>;
}) {
  const id = useId();
  const ligne = eleve.contenu.matieres.find((m) => m.matiere_id === matiereId);
  const enregistre = useRef(ligne?.appreciation_saisie ?? "");
  const [etat, setEtat] = useState<{ texte: string; echec: boolean } | null>(null);
  if (!ligne) return null;

  async function quitter(texte: string) {
    if (texte === enregistre.current && !etat?.echec) return;
    setEtat({ texte: "Enregistrement…", echec: false });
    try {
      await onEnregistrer(texte);
      enregistre.current = texte;
      setEtat({ texte: "Enregistré", echec: false });
    } catch (cause) {
      setEtat({ texte: `Non enregistré : ${message(cause)}`, echec: true });
    }
  }

  return (
    <li className="grid gap-1 sm:grid-cols-[14rem_1fr] sm:items-center sm:gap-x-4">
      <label className="text-sm font-medium text-slate-900" htmlFor={id}>
        {nomBulletin(eleve.contenu)}{" "}
        <span className="font-normal tabular-nums text-slate-600">{afficherMoyenne(ligne.moyenne)}</span>
      </label>
      <div>
        <input
          aria-describedby={`${id}-etat`}
          aria-invalid={etat?.echec || undefined}
          className={`${champ} placeholder:text-slate-600`}
          defaultValue={ligne.appreciation_saisie ?? ""}
          id={id}
          maxLength={200}
          onBlur={(event) => void quitter(event.target.value.trim())}
          placeholder={ligne.appreciation_saisie ? undefined : (ligne.appreciation ?? undefined)}
          type="text"
        />
        <p
          className={`text-sm empty:hidden ${etat?.echec ? "font-medium text-rose-800" : "text-slate-600"}`}
          id={`${id}-etat`}
          role="status"
        >
          {etat?.texte}
        </p>
      </div>
    </li>
  );
}

function Reglages({
  reglages,
  envoi,
  agir,
}: {
  reglages: BulletinsClasse["reglages"];
  envoi: boolean;
  agir: (action: () => Promise<unknown>, confirmation: string) => Promise<boolean>;
}) {
  const id = useId();
  const seuils = [
    ["tableau_honneur", "Tableau d’honneur"],
    ["encouragements", "Encouragements"],
    ["felicitations", "Félicitations"],
    ["passage", "Passage en classe supérieure"],
  ] as const;
  return (
    <details className={carte}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">Réglages des bulletins de l’école</summary>
      <form
        className="mt-4 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          const f = new FormData(event.currentTarget);
          const n = (nom: string) => Number(f.get(nom));
          void agir(
            () =>
              reglerBulletins(reglages.etablissement_id, {
                entete: String(f.get("entete") ?? "").trim() || null,
                tableau_honneur: n("tableau_honneur"),
                encouragements: n("encouragements"),
                felicitations: n("felicitations"),
                passage: n("passage"),
              }),
            "Réglages enregistrés pour toute l’école.",
          );
        }}
      >
        <div>
          <label className={etiquette} htmlFor={`${id}-entete`}>
            En-tête, sous le nom de l’école (adresse, téléphone, devise…)
          </label>
          <textarea
            className={champ}
            defaultValue={reglages.entete ?? ""}
            id={`${id}-entete`}
            maxLength={300}
            name="entete"
            rows={2}
          />
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-900">Moyenne minimale, sur 20</legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {seuils.map(([nom, label]) => (
              <div key={nom}>
                <label className={etiquette} htmlFor={`${id}-${nom}`}>
                  {label}
                </label>
                <input
                  className={champ}
                  defaultValue={reglages[nom]}
                  id={`${id}-${nom}`}
                  inputMode="decimal"
                  max={20}
                  min={0}
                  name={nom}
                  required
                  step="0.01"
                  type="number"
                />
              </div>
            ))}
          </div>
        </fieldset>
        <button className={principal} disabled={envoi} type="submit">
          Enregistrer les réglages
        </button>
      </form>
    </details>
  );
}
