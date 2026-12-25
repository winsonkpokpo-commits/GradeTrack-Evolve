"use client";

import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AlertTriangle, Check, Lightbulb, Lock, Printer, RefreshCw, Send, TrendingDown, TrendingUp, Undo2 } from "lucide-react";

import { DialogueBulletins, type BulletinIllustre } from "@/components/school/bulletin-imprimable";
import {
  cloturerPeriode,
  enregistrerAppreciations,
  enregistrerConseil,
  fetchBulletins,
  publierBulletins,
  reglerBulletins,
  rouvrirPeriode,
  type BulletinEleve,
  type BulletinsClasse,
  type ConseilEleve,
  type LigneBulletin,
} from "@/lib/api/bulletins";
import type { TrimestreClasse } from "@/lib/api/ecole";
import { fetchFichesClasse } from "@/lib/api/fiches";
import { fetchMoyennesClasse, type AnomalieMoyenne } from "@/lib/api/moyennes";
import { boutonAction, boutonPrincipal, petitAction, petitNeutre } from "@/components/ui/boutons";
import { appreciationAuto, evolution, proposerConseil, proposerMatiere } from "@/lib/classe/appreciations";
import { DECISIONS, DISTINCTIONS, nomBulletin, SANCTIONS } from "@/lib/classe/bulletin";
import { afficherMoyenne, afficherRang, decrireAnomalie, periodeEnCours, sousLeSeuil } from "@/lib/classe/moyennes";
import { useT } from "@/lib/langue/contexte";
import type { Traducteur } from "@/lib/langue/traduire";

const carte = "rounded-3xl border border-slate-200 bg-white p-5 sm:p-7";
const champ =
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-base text-slate-900 disabled:bg-slate-100";
const principal =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60";
const secondaire =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 disabled:opacity-60";
const etiquette = "mb-1 block text-sm font-medium text-slate-700";

const ACTIONS = {
  cloture: "Période clôturée",
  reouverture: "Période rouverte",
  publication: "Bulletins publiés",
  retrait: "Bulletins retirés aux familles",
} as const;

const jour = (t: Traducteur, iso: string) => new Date(iso).toLocaleDateString(t.locale, { dateStyle: "long" });
const message = (t: Traducteur, cause: unknown) =>
  cause instanceof Error ? cause.message : t("Une erreur inattendue est survenue.");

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
  const t = useT();
  const id = useId();
  const [choix, setChoix] = useState("");
  const parDate = [...trimestres].sort((a, b) => (a.date_debut ?? "9999").localeCompare(b.date_debut ?? "9999"));
  const enCours = periodeEnCours(parDate, new Date().toISOString().slice(0, 10));
  const trimestreId = choix || parDate[(enCours ?? 1) - 1]?.id || "";

  if (!trimestreId) {
    return (
      <p className={`${carte} text-sm text-slate-700`}>
        {t("Pas encore de période dans cette classe. La direction les crée avec l’année scolaire.")}
      </p>
    );
  }
  return (
    <div className="space-y-6">
      <div className="sm:max-w-xs">
        <label className={etiquette} htmlFor={`${id}-periode`}>
          {t("Période")}
        </label>
        <select
          className={champ}
          id={`${id}-periode`}
          onChange={(event) => setChoix(event.target.value)}
          value={trimestreId}
        >
          {parDate.map((periode) => (
            <option key={periode.id} value={periode.id}>
              {t(periode.nom)}
            </option>
          ))}
        </select>
      </div>
      <Periode
        classeId={classeId}
        key={trimestreId}
        lectureSeule={lectureSeule}
        onSaisir={onSaisir}
        precedenteId={parDate[parDate.findIndex((periode) => periode.id === trimestreId) - 1]?.id ?? null}
        trimestreId={trimestreId}
      />
    </div>
  );
}

type Dialogue = "cloture" | "reouverture" | "publication" | "retrait";

function Periode({
  classeId,
  trimestreId,
  precedenteId,
  lectureSeule,
  onSaisir,
}: {
  classeId: string;
  trimestreId: string;
  precedenteId: string | null;
  lectureSeule: boolean;
  onSaisir?: () => void;
}) {
  const t = useT();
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
      .catch((cause) => actif.current && setErreur(message(t, cause)));
  }, [charger, classeId, t]);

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
      setErreur(message(t, cause));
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
      setErreur(message(t, cause));
    } finally {
      setEnvoi(false);
    }
  }

  if (!donnees) {
    return erreur ? (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800" role="alert">
        <p>{t(erreur)}</p>
        <button className={`${secondaire} mt-3`} onClick={demarrer} type="button">
          {t("Réessayer")}
        </button>
      </div>
    ) : (
      <p className="text-sm text-slate-600" role="status">
        {t("Préparation des bulletins…")}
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
            <h2 className="flex items-center gap-2 text-2xl font-bold">
              {closeLe ? <Lock aria-hidden="true" className="h-4 w-4" /> : null}
              {publieeLe ? t("Bulletins publiés") : closeLe ? t("Période clôturée") : t("Bulletins en préparation")}
            </h2>
            <p className="mt-1 max-w-prose text-sm text-slate-700">
              {publieeLe
                ? t("Les élèves et leurs parents les voient depuis le {0}.", jour(t, publieeLe))
                : closeLe
                  ? t("Clôturée le {0} : notes et bulletins ne changent plus. Les familles ne voient encore rien.", jour(t, closeLe))
                  : t("Moyennes, rangs, appréciations et distinctions se remplissent seuls. Ajustez seulement ce que vous voulez changer.")}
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
              {t("Imprimer la classe")}
            </button>
            {direction && !closeLe ? (
              <button
                className={principal}
                disabled={envoi || eleves.length === sansMoyenne || anomalies.length > 0}
                onClick={() => setDialogue("cloture")}
                type="button"
              >
                <Lock aria-hidden="true" className="h-4 w-4" />
                {t("Clôturer la période")}
              </button>
            ) : null}
            {direction && closeLe ? (
              <>
                <button className={secondaire} disabled={envoi} onClick={() => setDialogue("reouverture")} type="button">
                  {t("Rouvrir")}
                </button>
                {publieeLe ? (
                  <button className={secondaire} disabled={envoi} onClick={() => setDialogue("retrait")} type="button">
                    {t("Retirer aux familles")}
                  </button>
                ) : (
                  <button className={principal} disabled={envoi} onClick={() => setDialogue("publication")} type="button">
                    <Send aria-hidden="true" className="h-4 w-4" />
                    {t("Publier aux familles")}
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
            {t(erreur)}</p>
        ) : null}
      </section>

      {!closeLe && anomalies.length > 0 ? (
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950">
          <h3 className="flex items-center gap-2 text-sm font-semibold">
            <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" />{t("À compléter avant la clôture ({0})", anomalies.length)}
          </h3>
          <ul className="mt-2 space-y-1 text-sm">
            {anomalies.map((a) => (
              <li key={a.matiere_id}>
                <strong className="font-semibold">{t(a.matiere)}</strong>{t(" : ")}{decrireAnomalie(a, t)}
              </li>
            ))}
          </ul>
          {onSaisir ? (
            <button className={`${secondaire} mt-3`} onClick={onSaisir} type="button">
              {t("Ouvrir les évaluations")}
            </button>
          ) : null}
        </section>
      ) : null}

      <section className={carte}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-2xl font-bold" id={`bulletins-${trimestreId}`}>
            {t("Élèves et conseil de classe")}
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
                  t("{0} passage(s) validé(s).", proposes.length),
                )
              }
              type="button"
            >
              {t("Valider le passage des {0} élève(s) à {1} ou plus", proposes.length, afficherMoyenne(reglages.passage, t))}
            </button>
          ) : null}
        </div>
        {eleves.length === 0 ? (
          <p className="mt-3 text-sm text-slate-700">{t("Aucun élève dans cette classe pour l’instant.")}</p>
        ) : (
          <div
            aria-labelledby={`bulletins-${trimestreId}`}
            className="tableau-classes mt-4 rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-indigo-600"
            role="region"
            tabIndex={0}
          >
            <table>
              <caption className="sr-only">{t("Résultat et décisions du conseil pour chaque élève")}</caption>
              <thead>
                <tr>
                  <th scope="col">{t("Élève")}</th>
                  <th scope="col">{t("Moyenne")}</th>
                  <th scope="col">{t("Rang")}</th>
                  <th scope="col">{t("Conseil")}</th>
                  {donnees.derniere ? <th scope="col">{t("Année")}</th> : null}
                  <th scope="col">{t("Bulletin")}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {eleves.map(({ inscription_id, contenu: c }, i) => {
                  const nom = nomBulletin(c);
                  const mentions = [
                    c.distinction && t(DISTINCTIONS[c.distinction]),
                    c.sanction && t(SANCTIONS[c.sanction]),
                  ].filter(Boolean);
                  return (
                    <tr key={inscription_id}>
                      <th scope="row">{nom}</th>
                      <td data-label={t("Moyenne")}>
                        {afficherMoyenne(c.moyenne, t)}
                        {c.etat === "provisoire" ? ` (${t("provisoire")})` : ""}
                      </td>
                      <td data-label={t("Rang")}>{afficherRang(c.rang, c.ex_aequo, t)}</td>
                      <td data-label={t("Conseil")}>{mentions.join(", ") || "—"}</td>
                      {donnees.derniere ? (
                        <td data-label={t("Année")}>
                          {afficherMoyenne(c.annuelle?.moyenne, t)}
                          {c.decision ? `, ${t(DECISIONS[c.decision])}` : ""}
                        </td>
                      ) : null}
                      <td data-label={t("Bulletin")}>
                        <div className="flex flex-wrap gap-2">
                          {modifiable && droits.conseil ? (
                            <button
                              aria-label={t("Conseil de classe : {0}", nom)}
                              className={secondaire}
                              onClick={() => setConseil(i)}
                              type="button"
                            >
                              {t("Conseil")}
                            </button>
                          ) : null}
                          <button
                            aria-label={t("Voir le bulletin de {0}", nom)}
                            className={secondaire}
                            disabled={envoi}
                            onClick={() => void ouvrir(inscription_id)}
                            type="button"
                          >
                            {t("Voir")}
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
          onEnregistrees={(matiere, textes) =>
            setDonnees((avant) =>
              avant && {
                ...avant,
                eleves: avant.eleves.map((e) =>
                  !textes.has(e.inscription_id)
                    ? e
                    : {
                        ...e,
                        contenu: {
                          ...e.contenu,
                          matieres: e.contenu.matieres.map((m) =>
                            m.matiere_id === matiere
                              ? {
                                  ...m,
                                  appreciation_saisie: textes.get(e.inscription_id) || null,
                                  appreciation: textes.get(e.inscription_id) || appreciationAuto(m.moyenne),
                                }
                              : m,
                          ),
                        },
                      },
                ),
              },
            )
          }
          precedenteId={precedenteId}
          trimestreId={trimestreId}
        />
      ) : null}

      {direction ? <Reglages agir={agir} envoi={envoi} reglages={reglages} /> : null}

      {donnees.journal.length > 0 ? (
        <details className={carte}>
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">{t("Historique")}</summary>
          <ul className="mt-3 space-y-1.5 text-sm text-slate-700">
            {donnees.journal.map((j, i) => (
              <li key={i}>
                {jour(t, j.cree_le)}{t(" : ")}{t(ACTIONS[j.action])}{j.auteur ? t(" par {0}", j.auteur) : ""}{j.motif ? ` (${j.motif})` : ""}</li>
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
              cloture: [() => cloturerPeriode(classeId, trimestreId), t("Période clôturée.")],
              reouverture: [() => rouvrirPeriode(classeId, trimestreId, motif), t("Période rouverte.")],
              publication: [() => publierBulletins(classeId, trimestreId, true), t("Bulletins publiés aux familles.")],
              retrait: [() => publierBulletins(classeId, trimestreId, false), t("Bulletins retirés aux familles.")],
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
            const ok = await agir(() => enregistrerConseil(classeId, trimestreId, [ligne]), t("Conseil enregistré."));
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
      <h2 className="text-2xl font-bold" id={id}>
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
  const t = useT();
  const id = useId();
  const { titre, texte, bouton } = CONFIRMATIONS[type];
  return (
    <Modale onFermer={onFermer} titre={t(titre)}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onValider(String(new FormData(event.currentTarget).get("motif") ?? "").trim());
        }}
      >
        <p className="mt-2 text-sm text-slate-700">{t(texte)}</p>
        {type === "cloture" && sansMoyenne > 0 ? (
          <p className="mt-2 text-sm font-medium text-amber-900">
            {t("{0} élève(s) sans moyenne n’auront pas de bulletin.", sansMoyenne)}
          </p>
        ) : null}
        {type === "reouverture" ? (
          <div className="mt-4">
            <label className={etiquette} htmlFor={id}>
              {t("Motif (obligatoire)")}
            </label>
            <input className={champ} id={id} maxLength={200} minLength={3} name="motif" required />
          </div>
        ) : null}
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <button className={secondaire} onClick={onFermer} type="button">
            {t("Annuler")}
          </button>
          <button className={principal} disabled={envoi} type="submit">
            {t(bouton)}</button>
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
  const t = useT();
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
            {t(texte)}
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
  const t = useT();
  const id = useId();
  const c = eleve.contenu;
  const annuelle = c.annuelle?.moyenne ?? null;
  const texteConseil = useRef<HTMLTextAreaElement>(null);
  const propositions = proposerConseil(c, eleve.inscription_id);
  const [idee, setIdee] = useState(-1);

  function proposer() {
    const suivante = (idee + 1) % propositions.length;
    if (texteConseil.current) texteConseil.current.value = propositions[suivante];
    setIdee(suivante);
  }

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
        {t("Moyenne {0}, rang {1}{2}", afficherMoyenne(c.moyenne, t), afficherRang(c.rang, c.ex_aequo, t), annuelle !== null ? t(", année {0}", afficherMoyenne(annuelle, t)) : "")}
      </p>
      <form className="mt-4 space-y-4" onSubmit={soumettre}>
        <Choix
          label={t("Distinction")}
          name="distinction"
          options={{ aucune: "Aucune", ...DISTINCTIONS }}
          valeur={eleve.distinction_choisie}
          vide={
            eleve.distinction_choisie === null && c.distinction
              ? t("Automatique : {0}", t(DISTINCTIONS[c.distinction]))
              : t("Automatique, selon la moyenne")
          }
        />
        <Choix label={t("Sanction")} name="sanction" options={SANCTIONS} valeur={c.sanction} vide={t("Aucune")} />
        {derniere ? (
          <div>
            <Choix
              label={t("Décision de fin d’année")}
              name="decision"
              options={DECISIONS}
              valeur={c.decision}
              vide={t("À décider")}
            />
            {annuelle !== null ? (
              <p className="mt-1 text-sm text-slate-600">
                {sousLeSeuil(annuelle, passage)
                  ? t("Sous la moyenne de passage ({0}).", afficherMoyenne(passage, t))
                  : t("Atteint la moyenne de passage ({0}).", afficherMoyenne(passage, t))}
              </p>
            ) : null}
          </div>
        ) : null}
        <div>
          <label className={etiquette} htmlFor={`${id}-heures`}>
            {t("Heures d’absence (facultatif)")}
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
              eleve.heures_saisies === null && c.heures_absence !== null ? t("Automatique : {0}", c.heures_absence) : undefined
            }
            type="number"
          />
        </div>
        <div>
          <label className={etiquette} htmlFor={`${id}-appreciation`}>
            {t("Appréciation du conseil (facultatif)")}
          </label>
          <textarea
            className={champ}
            defaultValue={c.appreciation ?? ""}
            id={`${id}-appreciation`}
            maxLength={400}
            name="appreciation"
            ref={texteConseil}
            rows={4}
          />
          {propositions.length > 0 ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <button className={petitAction} onClick={proposer} type="button">
                {idee < 0 ? (
                  <Lightbulb aria-hidden="true" className="h-4 w-4" />
                ) : (
                  <RefreshCw aria-hidden="true" className="h-4 w-4" />
                )}
                {idee < 0 ? t("Proposer une phrase") : t("Autre idée")}
              </button>
              <p className="text-sm text-slate-700" role="status">
                {idee < 0 ? "" : t("Phrase proposée : relisez-la avant d’enregistrer.")}
              </p>
            </div>
          ) : null}
        </div>
        {erreur ? (
          <p className="text-sm font-medium text-rose-800" role="alert">
            {t(erreur)}</p>
        ) : null}
        <div className="flex flex-wrap justify-end gap-2">
          <button className={secondaire} onClick={onFermer} type="button">
            {t("Annuler")}
          </button>
          <button className={resteUnSuivant ? secondaire : principal} disabled={envoi} type="submit" value="fin">
            {t("Enregistrer")}
          </button>
          {resteUnSuivant ? (
            <button className={principal} disabled={envoi} type="submit" value="suivant">
              {t("Enregistrer et suivant")}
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
  precedenteId,
  eleves,
  matieres,
  onEnregistrees,
}: {
  classeId: string;
  trimestreId: string;
  precedenteId: string | null;
  eleves: BulletinEleve[];
  matieres: { matiere_id: string; nom: string }[];
  /** Textes enregistrés, par inscription. */
  onEnregistrees: (matiere: string, textes: Map<string, string>) => void;
}) {
  const t = useT();
  const id = useId();
  const [matiereId, setMatiereId] = useState(matieres[0].matiere_id);
  /** Propositions pas encore enregistrées : « matière-inscription » → numéro de la phrase. */
  const [brouillons, setBrouillons] = useState<Record<string, number>>({});
  const [precedentes, setPrecedentes] = useState<Map<string, number | null>>(new Map());
  const [envoi, setEnvoi] = useState(false);
  const [statut, setStatut] = useState<{ texte: string; echec: boolean } | null>(null);

  // Moyennes de la période d'avant, pour dire « en progrès » ou « en baisse ». Sans elles, on propose quand même.
  useEffect(() => {
    if (!precedenteId) return;
    let actif = true;
    fetchBulletins(classeId, precedenteId)
      .then((lus) => {
        if (!actif) return;
        setPrecedentes(
          new Map(
            lus.eleves.flatMap((e) =>
              e.contenu.matieres.map((m) => [`${m.matiere_id}-${e.inscription_id}`, m.moyenne] as const),
            ),
          ),
        );
      })
      .catch(() => undefined);
    return () => {
      actif = false;
    };
  }, [classeId, precedenteId]);

  const cle = (inscription: string) => `${matiereId}-${inscription}`;
  const lignes = eleves.flatMap((eleve) => {
    const ligne = eleve.contenu.matieres.find((m) => m.matiere_id === matiereId);
    if (!ligne) return [];
    const precedente = precedentes.get(cle(eleve.inscription_id));
    const phrases = proposerMatiere(ligne, {
      cle: eleve.inscription_id,
      precedente,
      calendrier: eleve.contenu.periode.calendrier,
    });
    const numero = brouillons[cle(eleve.inscription_id)];
    return [
      {
        eleve,
        ligne,
        phrases,
        ecart: evolution(ligne.moyenne, precedente),
        brouillon: numero === undefined || !phrases.length ? null : phrases[numero % phrases.length],
      },
    ];
  });
  // Une moyenne provisoire changera : on ne prépare pas sa phrase d'office.
  const aPreparer = lignes.filter(
    (l) => !l.ligne.appreciation_saisie && l.brouillon === null && l.ligne.etat === "complete" && l.phrases.length > 0,
  );
  const provisoires = lignes.filter((l) => !l.ligne.appreciation_saisie && l.ligne.etat === "provisoire").length;
  const enAttente = lignes.filter((l) => l.brouillon !== null);

  function retirerBrouillons(inscriptions: string[]) {
    const cles = new Set(inscriptions.map(cle));
    setBrouillons((avant) => Object.fromEntries(Object.entries(avant).filter(([k]) => !cles.has(k))));
  }

  async function enregistrer(textes: Map<string, string>) {
    await enregistrerAppreciations(
      classeId,
      trimestreId,
      matiereId,
      [...textes].map(([inscription_id, texte]) => ({ inscription_id, texte })),
    );
    onEnregistrees(matiereId, textes);
  }

  async function garderTout() {
    setEnvoi(true);
    setStatut(null);
    const textes = new Map(enAttente.map((l) => [l.eleve.inscription_id, l.brouillon!]));
    let gardees = textes.size;
    try {
      try {
        await enregistrer(textes);
        retirerBrouillons([...textes.keys()]);
      } catch (cause) {
        // Un seul élève parti ferait refuser toute la classe : on reprend alors un par un.
        if (!message(t, cause).includes("eleve_hors_classe")) throw cause;
        for (const [inscription, texte] of textes) {
          try {
            await enregistrer(new Map([[inscription, texte]]));
          } catch (seul) {
            if (!message(t, seul).includes("eleve_hors_classe")) throw seul;
            gardees -= 1;
          }
          retirerBrouillons([inscription]);
        }
      }
      const partis = textes.size - gardees;
      setStatut({
        texte:
          t("{0} appréciation{1}.", gardees, gardees > 1 ? t("s enregistrées") : t(" enregistrée")) +
          (partis ? t(" {0} élève{1} plus dans la classe.", partis, partis > 1 ? t("s ne sont") : t(" n’est")) : ""),
        echec: false,
      });
    } catch (cause) {
      setStatut({ texte: t("Non enregistré : {0}", message(t, cause)), echec: true });
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <section className="rounded-3xl bg-indigo-50 p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="text-2xl font-bold">{t("Appréciations")}</h3>
          <p className="mt-1 max-w-prose text-sm text-slate-700">
            {t("GradeTrack propose une phrase d’après les notes. Vous relisez, vous corrigez, vous gardez. Un champ vide garde la mention automatique.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {aPreparer.length > 0 ? (
            <button
              className={enAttente.length ? boutonAction : boutonPrincipal}
              disabled={envoi}
              onClick={() => {
                setStatut(null);
                setBrouillons((avant) => ({
                  ...avant,
                  ...Object.fromEntries(aPreparer.map((l) => [cle(l.eleve.inscription_id), 0])),
                }));
              }}
              type="button"
            >
              <Lightbulb aria-hidden="true" className="h-4 w-4" />
              {t("Proposer pour {0} élève{1}", aPreparer.length, aPreparer.length > 1 ? "s" : "")}
            </button>
          ) : null}
          {enAttente.length > 0 ? (
            <button className={boutonPrincipal} disabled={envoi} onClick={() => void garderTout()} type="button">
              <Check aria-hidden="true" className="h-4 w-4" />
              {envoi
                ? t("Enregistrement…")
                : t("Garder {0}", enAttente.length > 1 ? t("les {0} propositions", enAttente.length) : t("la proposition"))}
            </button>
          ) : null}
        </div>
      </div>
      <p
        className={`mt-3 text-sm font-medium empty:hidden ${statut?.echec ? "text-rose-800" : "text-sauge-fonce"}`}
        role="status"
      >
        {statut?.texte}
      </p>
      {matieres.length > 1 ? (
        <div className="mt-4 sm:max-w-xs">
          <label className={etiquette} htmlFor={`${id}-matiere`}>
            {t("Matière")}
          </label>
          <select
            className={champ}
            disabled={envoi}
            id={`${id}-matiere`}
            onChange={(event) => {
              setStatut(null);
              setMatiereId(event.target.value);
            }}
            value={matiereId}
          >
            {matieres.map((m) => (
              <option key={m.matiere_id} value={m.matiere_id}>
                {t(m.nom)}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <p className="mt-3 text-sm font-semibold text-indigo-900">{t(matieres[0].nom)}</p>
      )}
      {provisoires > 0 ? (
        <p className="mt-3 text-sm text-slate-700">
          {t("{0} moyenne{1} encore provisoire{2} : attendez les dernières notes, ou demandez une idée élève par élève.", provisoires, provisoires > 1 ? "s" : "", provisoires > 1 ? "s" : "")}
        </p>
      ) : null}
      <ul className="mt-4 space-y-2">
        {lignes.map(({ eleve, ligne, phrases, ecart, brouillon }) => {
          const numero = brouillons[cle(eleve.inscription_id)];
          return (
            <LigneAppreciation
              brouillon={brouillon}
              bloque={envoi}
              calendrier={eleve.contenu.periode.calendrier}
              ecart={ecart}
              key={cle(eleve.inscription_id)}
              ligne={ligne}
              nom={nomBulletin(eleve.contenu)}
              onAnnuler={() => retirerBrouillons([eleve.inscription_id])}
              onEnregistrer={(texte) => enregistrer(new Map([[eleve.inscription_id, texte]]))}
              onProposer={
                phrases.length
                  ? () =>
                      setBrouillons((avant) => ({
                        ...avant,
                        [cle(eleve.inscription_id)]: numero === undefined ? 0 : (numero + 1) % phrases.length,
                      }))
                  : null
              }
            />
          );
        })}
      </ul>
    </section>
  );
}

function LigneAppreciation({
  ligne,
  nom,
  ecart,
  calendrier,
  brouillon,
  bloque,
  onProposer,
  onAnnuler,
  onEnregistrer,
}: {
  ligne: LigneBulletin;
  nom: string;
  /** Écart avec la période précédente. */
  ecart: number | null;
  calendrier: "trimestre" | "semestre";
  /** Phrase proposée, pas encore enregistrée. */
  brouillon: string | null;
  bloque: boolean;
  onProposer: (() => void) | null;
  onAnnuler: () => void;
  onEnregistrer: (texte: string) => Promise<void>;
}) {
  const t = useT();
  const id = useId();
  const enregistre = ligne.appreciation_saisie ?? "";
  /** Texte tapé, pas encore enregistré. */
  const [saisie, setSaisie] = useState<string | null>(null);
  const [etat, setEtat] = useState<{ texte: string; echec: boolean } | null>(null);
  const enCours = useRef(false);

  async function garder(brut: string) {
    if (enCours.current) return;
    // Le bulletin l'imprime sur une ligne de tableau.
    const texte = brut.replace(/\s+/g, " ").trim();
    if (texte === enregistre) {
      setSaisie(null);
      onAnnuler();
      setEtat(null);
      return;
    }
    enCours.current = true;
    setEtat({ texte: t("Enregistrement…"), echec: false });
    try {
      await onEnregistrer(texte);
      // Une proposition demandée pendant l'envoi d'un texte tapé reste affichée.
      if (brut === brouillon) onAnnuler();
      setSaisie((avant) => (avant === brut ? null : avant));
      setEtat({ texte: t("Enregistré"), echec: false });
    } catch (cause) {
      setEtat({ texte: t("Non enregistré : {0}", message(t, cause)), echec: true });
    } finally {
      enCours.current = false;
    }
  }

  const propose = brouillon !== null;
  return (
    <li
      className={`grid gap-x-4 gap-y-2 rounded-2xl p-3 sm:grid-cols-[13rem_1fr] sm:p-4 ${propose ? "bg-sable" : "bg-white"}`}
    >
      <div>
        <label className="text-sm font-semibold text-slate-900" htmlFor={id}>
          {nom}
        </label>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm tabular-nums text-slate-700">
          <span className="font-semibold">{afficherMoyenne(ligne.moyenne, t)}</span>
          {ligne.etat === "provisoire" ? <span>{t("provisoire")}</span> : null}
          {ecart ? (
            <span className={`inline-flex items-center gap-1 ${ecart > 0 ? "text-sauge-fonce" : "text-terre-fonce"}`}>
              {ecart > 0 ? (
                <TrendingUp aria-hidden="true" className="h-4 w-4" />
              ) : (
                <TrendingDown aria-hidden="true" className="h-4 w-4" />
              )}
              {ecart > 0 ? "+" : "−"}
              {afficherMoyenne(Math.abs(ecart), t)}
              <span className="sr-only">{" "}{t("depuis le {0} précédent", t(calendrier))}</span>
            </span>
          ) : null}
        </p>
      </div>
      <div>
        <textarea
          aria-describedby={`${id}-etat`}
          aria-invalid={etat?.echec || undefined}
          className={`${champ} block resize-none [field-sizing:content] placeholder:text-slate-600`}
          disabled={bloque}
          id={id}
          maxLength={200}
          onBlur={(event) => {
            // Passer sur une proposition ne l'enregistre pas : il faut la garder ou la corriger.
            if (!propose && saisie !== null) void garder(event.target.value);
          }}
          onChange={(event) => {
            setSaisie(event.target.value);
            setEtat(null);
            if (propose) onAnnuler();
          }}
          placeholder={enregistre ? undefined : (ligne.appreciation ?? undefined)}
          rows={2}
          value={brouillon ?? saisie ?? enregistre}
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {propose ? (
            <button
              aria-label={t("Garder la proposition pour {0}", nom)}
              className={petitNeutre}
              disabled={bloque}
              onClick={() => {
                setSaisie(null);
                void garder(brouillon);
              }}
              type="button"
            >
              <Check aria-hidden="true" className="h-4 w-4" />
              {t("Garder")}
            </button>
          ) : null}
          {onProposer ? (
            <button
              aria-label={t("{0} pour {1}", propose ? t("Autre idée") : t("Proposer une phrase"), nom)}
              className={propose ? petitNeutre : petitAction}
              disabled={bloque}
              onClick={() => {
                setEtat(null);
                onProposer();
              }}
              type="button"
            >
              {propose ? (
                <RefreshCw aria-hidden="true" className="h-4 w-4" />
              ) : (
                <Lightbulb aria-hidden="true" className="h-4 w-4" />
              )}
              {propose ? t("Autre idée") : t("Proposer")}
            </button>
          ) : null}
          {propose ? (
            <button
              aria-label={t("Retirer la proposition pour {0}", nom)}
              className={petitNeutre}
              disabled={bloque}
              onClick={onAnnuler}
              type="button"
            >
              <Undo2 aria-hidden="true" className="h-4 w-4" />
              {t("Retirer")}
            </button>
          ) : null}
          <p
            className={`text-sm empty:hidden ${etat?.echec ? "font-medium text-rose-800" : "text-slate-700"}`}
            id={`${id}-etat`}
            role="status"
          >
            {propose && !etat ? t("À relire") : etat?.texte}
          </p>
        </div>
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
  const t = useT();
  const id = useId();
  const seuils = [
    ["tableau_honneur", t("Tableau d’honneur")],
    ["encouragements", t("Encouragements")],
    ["felicitations", t("Félicitations")],
    ["passage", t("Passage en classe supérieure")],
  ] as const;
  return (
    <details className={carte}>
      <summary className="cursor-pointer text-sm font-semibold text-slate-900">{t("Réglages des bulletins de l’école")}</summary>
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
            t("Réglages enregistrés pour toute l’école."),
          );
        }}
      >
        <div>
          <label className={etiquette} htmlFor={`${id}-entete`}>
            {t("En-tête, sous le nom de l’école (adresse, téléphone, devise…)")}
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
          <legend className="text-sm font-medium text-slate-900">{t("Moyenne minimale, sur 20")}</legend>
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
          {t("Enregistrer les réglages")}
        </button>
      </form>
    </details>
  );
}
