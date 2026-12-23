"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  BookOpen,
  CalendarClock,
  FileSpreadsheet,
  GraduationCap,
  Plus,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";

import { CodeClassePanel } from "@/components/school/code-classe-panel";
import { AnneeScolairePanel } from "@/components/school/annee-scolaire-panel";
import { ListeClassePanel } from "@/components/school/liste-classe-panel";
import { ChampsNiveauSerie } from "@/components/school/champs-niveau-serie";
import {
  affecterProfesseurClasse,
  ajouterMatiereMaquette,
  annulerInvitationProfesseur,
  creerClasseScolaire,
  creerCreneauEmploiDuTemps,
  creerNoteOfficielleClasse,
  creerTrimestreClasse,
  fetchClassesScolairesGerees,
  fetchElevesClasse,
  fetchEmploiDuTempsClasse,
  fetchEtablissementsAdmin,
  fetchInvitationsProfesseurClasse,
  fetchMaquetteClasse,
  preremplirReferentiel,
  fetchNotesOfficiellesClasse,
  fetchTrimestresClasse,
  supprimerCreneauEmploiDuTemps,
  supprimerMatiereMaquette,
  supprimerNoteOfficielleClasse,
  supprimerTrimestreClasse,
  type ClasseScolaireGeree,
  type EleveClasse,
  type EmploiDuTempsCreneau,
  type EtablissementAdmin,
  type InvitationProfesseurClasse,
  type MaquetteItem,
  type NoteOfficielle,
  type TrimestreClasse,
} from "@/lib/api/ecole";
import { fetchMatieres, type MatiereOption } from "@/lib/api/notes";
import { ClassOverview } from "@/components/school/class-overview";
import { fonctionDe } from "@/lib/ecole/direction";

type ProfessorWorkspaceProps = {
  isAdmin?: boolean;
  /** Classe à afficher, demandée depuis le tableau de bord. */
  demande?: { classeId: string } | null;
  onModification?: () => void;
};

const JOURS = [
  "Lundi",
  "Mardi",
  "Mercredi",
  "Jeudi",
  "Vendredi",
  "Samedi",
  "Dimanche",
];

const inputClass =
  "min-h-10 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const formatNombre = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function messageErreur(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : "Une erreur inattendue est survenue.";
}

export function ProfessorWorkspace({
  isAdmin = false,
  demande = null,
  onModification,
}: ProfessorWorkspaceProps) {
  const choixClasse = useRef<HTMLSelectElement>(null);
  const [classes, setClasses] = useState<ClasseScolaireGeree[]>([]);
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[]>([]);
  const [catalogueMatieres, setCatalogueMatieres] = useState<MatiereOption[]>([]);
  const [classeId, setClasseId] = useState("");
  const [onglet, setOnglet] = useState<"synthese" | "notes" | "referentiel" | "edt">("synthese");

  const [eleves, setEleves] = useState<EleveClasse[]>([]);
  const [maquette, setMaquette] = useState<MaquetteItem[]>([]);
  const [trimestres, setTrimestres] = useState<TrimestreClasse[]>([]);
  const [edt, setEdt] = useState<EmploiDuTempsCreneau[]>([]);
  const [notes, setNotes] = useState<NoteOfficielle[]>([]);

  const [chargement, setChargement] = useState(true);
  const [chargementClasse, setChargementClasse] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [statut, setStatut] = useState<string | null>(null);

  // Formulaires
  const [showCreateClass, setShowCreateClass] = useState(false);
  const [newClassEtabId, setNewClassEtabId] = useState("");
  const [newClassNom, setNewClassNom] = useState("");

  const [profEmail, setProfEmail] = useState("");
  const [profSpecialite, setProfSpecialite] = useState("");
  const [invitationsProf, setInvitationsProf] = useState<InvitationProfesseurClasse[]>([]);

  const [noteInscriptionId, setNoteInscriptionId] = useState("");
  const [noteMatiereId, setNoteMatiereId] = useState("");
  const [noteTrimestreId, setNoteTrimestreId] = useState("");
  const [noteValeur, setNoteValeur] = useState("");
  const [noteCoef, setNoteCoef] = useState("1");
  const [noteType, setNoteType] = useState("devoir");
  const [noteCommentaire, setNoteCommentaire] = useState("");

  const [maqMatiereId, setMaqMatiereId] = useState("");
  const [maqCoef, setMaqCoef] = useState("1");
  const [maqObjectifs, setMaqObjectifs] = useState("");

  const [triNom, setTriNom] = useState("");
  const [triDebut, setTriDebut] = useState("");
  const [triFin, setTriFin] = useState("");

  const [edtMatiereId, setEdtMatiereId] = useState("");
  const [edtJour, setEdtJour] = useState("1");
  const [edtDebut, setEdtDebut] = useState("08:00");
  const [edtFin, setEdtFin] = useState("09:00");
  const [edtSalle, setEdtSalle] = useState("");

  // `silencieux` : actualise sans remplacer l'écran par l'état de chargement.
  const chargerBase = useCallback(async (silencieux = false) => {
    setChargement(!silencieux);
    setErreur(null);
    try {
      const [classesChargees, matieresChargees, etabsCharges] = await Promise.all([
        fetchClassesScolairesGerees(),
        fetchMatieres(),
        isAdmin ? fetchEtablissementsAdmin() : Promise.resolve([]),
      ]);
      setClasses(classesChargees);
      setCatalogueMatieres(matieresChargees);
      setEtablissements(etabsCharges);
      setNewClassEtabId((prev) => prev || etabsCharges.find((e) => fonctionDe(e) !== "surveillant")?.id || "");
      setClasseId((prev) =>
        classesChargees.some((c) => c.id === prev && !c.annee_close)
          ? prev
          : (classesChargees[0]?.id ?? ""),
      );
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargement(false);
    }
  }, [isAdmin]);

  const chargerDetailsClasse = useCallback(async (id: string) => {
    if (!id) return;
    setChargementClasse(true);
    setErreur(null);
    try {
      const [elevesData, maqData, triData, edtData, notesData] =
        await Promise.all([
          fetchElevesClasse(id),
          fetchMaquetteClasse(id),
          fetchTrimestresClasse(id),
          fetchEmploiDuTempsClasse(id),
          fetchNotesOfficiellesClasse(id),
        ]);
      setEleves(elevesData);
      setMaquette(maqData);
      setTrimestres(triData);
      setEdt(edtData);
      setNotes(notesData);

      setNoteInscriptionId((prev) =>
        elevesData.some((e) => e.inscription_id === prev)
          ? prev
          : (elevesData[0]?.inscription_id ?? ""),
      );
      setNoteMatiereId((prev) =>
        maqData.some((m) => m.matiere_id === prev)
          ? prev
          : (maqData[0]?.matiere_id ?? ""),
      );
      setEdtMatiereId((prev) =>
        maqData.some((m) => m.matiere_id === prev)
          ? prev
          : (maqData[0]?.matiere_id ?? ""),
      );
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setChargementClasse(false);
    }
  }, []);

  useEffect(() => {
    void chargerBase();
  }, [chargerBase]);

  useEffect(() => {
    if (classeId) {
      void chargerDetailsClasse(classeId);
    }
  }, [classeId, chargerDetailsClasse]);

  useEffect(() => {
    if (!demande) return;
    setClasseId(demande.classeId);
    setOnglet("synthese");
    // Le focus amène aussi l'écran sur la classe choisie.
    choixClasse.current?.focus();
  }, [demande]);

  const chargerInvitationsProf = useCallback(async (id: string) => {
    if (!isAdmin || !id) {
      setInvitationsProf([]);
      return;
    }
    try {
      setInvitationsProf(await fetchInvitationsProfesseurClasse(id));
    } catch (cause) {
      setErreur(messageErreur(cause));
    }
  }, [isAdmin]);

  useEffect(() => {
    void chargerInvitationsProf(classeId);
  }, [classeId, chargerInvitationsProf]);

  async function executer(
    action: () => Promise<string | void>,
    confirmation: string,
  ): Promise<void> {
    setErreur(null);
    setStatut(null);
    setEnvoi(true);
    try {
      const message = await action();
      setStatut(message || confirmation);
      onModification?.();
    } catch (cause) {
      setErreur(messageErreur(cause));
    } finally {
      setEnvoi(false);
    }
  }

  async function soumettreCreationClasse(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await executer(async () => {
      const classe = await creerClasseScolaire({
        etablissement_id: newClassEtabId,
        nom: newClassNom.trim(),
        niveau: String(form.get("niveau") ?? ""),
        serie: String(form.get("serie") ?? "") || null,
        appliquer_modele: form.get("appliquer_modele") === "on",
      });
      setNewClassNom("");
      setShowCreateClass(false);
      await chargerBase();
      return classe.referentiel_prerempli > 0
        ? `Classe créée : ${classe.referentiel_prerempli} matières et leurs coefficients ajoutés au référentiel, à ajuster si besoin.`
        : "Classe créée. Ajoutez ses matières dans l’onglet Référentiel & Équipe.";
    }, "Classe créée avec succès.");
  }

  async function soumettreAffectationProf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId) return;
    await executer(async () => {
      const email = profEmail.trim();
      const resultat = await affecterProfesseurClasse(classeId, {
        email,
        specialite: profSpecialite.trim() || null,
      });
      setProfEmail("");
      setProfSpecialite("");
      if (resultat.resultat === "invite") {
        await chargerInvitationsProf(classeId);
        return `Invitation créée pour ${email}. GradeTrack n’envoie pas d’e-mail : prévenez cette personne. Elle se connecte, ou crée un compte, avec cette adresse, puis accepte sur son tableau de bord.`;
      }
      return "Professeur affecté à la classe.";
    }, "Professeur affecté à la classe.");
  }

  async function annulerInvitationProf(invitation: InvitationProfesseurClasse) {
    await executer(async () => {
      await annulerInvitationProfesseur(invitation.id);
      await chargerInvitationsProf(classeId);
    }, `Invitation pour ${invitation.email_invite} annulée.`);
  }

  async function soumettreNoteOfficielle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId || !noteInscriptionId || !noteMatiereId) return;
    await executer(async () => {
      await creerNoteOfficielleClasse(classeId, {
        inscription_id: noteInscriptionId,
        matiere_id: noteMatiereId,
        trimestre_id: noteTrimestreId || null,
        valeur: Number(noteValeur),
        coefficient: Number(noteCoef),
        type_evaluation: noteType.trim() || "devoir",
        commentaire: noteCommentaire.trim() || null,
      });
      setNoteValeur("");
      setNoteCommentaire("");
      await chargerDetailsClasse(classeId);
    }, "Note officielle enregistrée.");
  }

  async function soumettreMaquette(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId || !maqMatiereId) return;
    await executer(async () => {
      await ajouterMatiereMaquette(classeId, {
        matiere_id: maqMatiereId,
        coefficient: Number(maqCoef),
        objectifs: maqObjectifs.trim() || null,
      });
      setMaqMatiereId("");
      setMaqCoef("1");
      setMaqObjectifs("");
      await chargerDetailsClasse(classeId);
    }, "Matière ajoutée au référentiel de la classe.");
  }

  async function soumettreTrimestre(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId) return;
    await executer(async () => {
      await creerTrimestreClasse(classeId, {
        nom: triNom.trim(),
        date_debut: triDebut || null,
        date_fin: triFin || null,
      });
      setTriNom("");
      setTriDebut("");
      setTriFin("");
      await chargerDetailsClasse(classeId);
    }, "Période officielle ajoutée.");
  }

  async function soumettreCreneauEdt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId || !edtMatiereId) return;
    await executer(async () => {
      await creerCreneauEmploiDuTemps(classeId, {
        matiere_id: edtMatiereId,
        jour_semaine: Number(edtJour),
        heure_debut: edtDebut,
        heure_fin: edtFin,
        salle: edtSalle.trim() || null,
      });
      setEdtSalle("");
      await chargerDetailsClasse(classeId);
    }, "Créneau ajouté à l’emploi du temps officiel.");
  }

  const eleveNomMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of eleves) {
      const full = [e.prenom, e.nom].filter(Boolean).join(" ").trim();
      map.set(e.eleve_id, full || e.email);
    }
    return map;
  }, [eleves]);

  const matiereNomMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of catalogueMatieres) {
      map.set(m.id, m.nom);
    }
    return map;
  }, [catalogueMatieres]);

  const classeActive = classes.find((c) => c.id === classeId);
  const anneeClose = classeActive?.annee_close ?? false;
  // Le serveur refuse de toute façon les modifications du surveillant général.
  const consultation = etablissements.some(
    (e) => e.id === classeActive?.etablissement_id && fonctionDe(e) === "surveillant",
  );
  const lectureSeule = anneeClose || consultation;
  const etablissementsGeres = etablissements.filter((e) => fonctionDe(e) !== "surveillant");

  if (chargement) {
    return (
      <div className="space-y-4">
        <p role="status" className="text-sm font-medium text-slate-500">
          Chargement de l’espace classe…
        </p>
        <div className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {erreur ? (
        <p
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          {erreur}
        </p>
      ) : null}
      {statut ? (
        <p
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900"
        >
          {statut}
        </p>
      ) : null}

      {etablissements.filter((e) => fonctionDe(e) === "directeur").map((etablissement) => (
        <AnneeScolairePanel
          key={etablissement.id}
          etablissement={etablissement}
          classes={classes}
          onChange={() => {
            // L'un après l'autre : le passage d'année change la classe affichée.
            void chargerDetailsClasse(classeId).then(() => chargerBase(true));
            onModification?.();
          }}
        />
      ))}

      {/* Sélecteur de classe + bouton Créer une classe */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card">
        <div className="min-w-60 flex-1">
          <label
            htmlFor="prof-classe-select"
            className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500"
          >
            Classe gérée
          </label>
          <select
            id="prof-classe-select"
            ref={choixClasse}
            value={classeId}
            onChange={(e) => setClasseId(e.target.value)}
            className={inputClass}
          >
            {classes.length === 0 ? (
              <option value="">Aucune classe attribuée</option>
            ) : (
              classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.etablissement_nom} — {c.nom} ({c.niveau})
                  {c.annee_close ? ` — ${c.annee_scolaire}, année close` : ""}
                </option>
              ))
            )}
          </select>
        </div>

        {isAdmin && etablissementsGeres.length > 0 ? (
          <button
            type="button"
            onClick={() => setShowCreateClass((v) => !v)}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {showCreateClass ? "Fermer" : "Nouvelle classe"}
          </button>
        ) : null}
      </div>

      {showCreateClass && isAdmin ? (
        <form
          onSubmit={soumettreCreationClasse}
          className="grid gap-4 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-5 sm:grid-cols-4"
        >
          <div>
            <label htmlFor="new-class-etab" className="mb-1 block text-xs font-semibold text-slate-700">
              Établissement
            </label>
            <select
              id="new-class-etab"
              value={newClassEtabId}
              onChange={(e) => setNewClassEtabId(e.target.value)}
              required
              className={inputClass}
            >
              {etablissementsGeres.map((et) => (
                <option key={et.id} value={et.id}>
                  {et.nom} ({et.ville})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="new-class-nom" className="mb-1 block text-xs font-semibold text-slate-700">
              Nom de la classe
            </label>
            <input
              id="new-class-nom"
              value={newClassNom}
              onChange={(e) => setNewClassNom(e.target.value)}
              placeholder="ex. Terminale S2"
              required
              className={inputClass}
            />
          </div>
          <ChampsNiveauSerie
            idPrefixe="new-class"
            nomNiveau="niveau"
            nomSerie="serie"
            classeChamp={inputClass}
          />
          <div className="flex items-end gap-2">
            <button
              type="submit"
              disabled={envoi}
              className="min-h-10 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              Créer
            </button>
          </div>
          <label className="flex items-start gap-2 text-sm text-slate-700 sm:col-span-4">
            <input
              type="checkbox"
              name="appliquer_modele"
              defaultChecked
              className="mt-1 accent-indigo-600"
            />
            <span>
              Préremplir les matières et coefficients habituels au Bénin pour ce niveau
              <span className="block text-xs text-slate-500">Vous pourrez ensuite ajuster chaque coefficient.</span>
            </span>
          </label>
        </form>
      ) : null}

      {classeId ? (
        <>
          {consultation ? (
            <p className="rounded-2xl border border-slate-300 bg-slate-50 p-4 text-sm font-medium text-slate-800">
              Votre fonction de surveillant général permet de consulter cette classe, sans la modifier.
            </p>
          ) : null}
          {anneeClose ? (
            <p className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
              Année {classeActive?.annee_scolaire} close : cette classe se consulte, mais ne se modifie plus.
            </p>
          ) : (
            <CodeClassePanel
              key={classeId}
              classeId={classeId}
              classeNom={classeActive?.nom ?? ""}
              etablissementNom={classeActive?.etablissement_nom ?? ""}
              isAdmin={isAdmin && !consultation}
              onEleveAccepte={() => {
                void chargerDetailsClasse(classeId);
                onModification?.();
              }}
            />
          )}

          <ListeClassePanel key={`liste-${classeId}`} classeId={classeId} eleves={eleves} lectureSeule={lectureSeule} />

          {/* KPIs classe */}
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Élèves consentis</span>
                <Users className="h-4 w-4 text-cyan-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {eleves.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Matières maquette</span>
                <BookOpen className="h-4 w-4 text-indigo-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {maquette.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Notes officielles</span>
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {notes.length}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-card">
              <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
                <span>Créneaux EDT</span>
                <CalendarClock className="h-4 w-4 text-violet-600" aria-hidden="true" />
              </div>
              <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                {edt.length}
              </p>
            </div>
          </div>

          {/* Onglets */}
          <div
            role="tablist"
            aria-label="Sections de gestion de classe"
            // Une seule ligne d'onglets, qui défile si l'écran est étroit.
            className="flex max-w-full gap-1.5 overflow-x-auto rounded-2xl border border-slate-200 bg-white p-1.5 shadow-card sm:w-fit"
          >
            {[
              { id: "synthese" as const, label: "Vue d’ensemble" },
              { id: "notes" as const, label: "Notes officielles & Élèves" },
              { id: "referentiel" as const, label: "Référentiel & Équipe" },
              { id: "edt" as const, label: "Emploi du temps officiel" },
            ].map((tab) => (
              <button
                key={tab.id}
                id={`onglet-prof-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={onglet === tab.id}
                onClick={() => setOnglet(tab.id)}
                // Onglet choisi : fond sombre et soulignement (jamais la couleur seule).
                className={`relative flex-none rounded-xl px-4 py-2 text-xs font-semibold transition aria-selected:after:absolute aria-selected:after:inset-x-4 aria-selected:after:bottom-1 aria-selected:after:border-b-2 aria-selected:after:border-white ${
                  onglet === tab.id
                    ? "bg-slate-950 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {chargementClasse ? (
            <p role="status" className="text-sm text-slate-500">
              Chargement des données de la classe…
            </p>
          ) : null}

          {/* Onglet 0 : Vue d'ensemble */}
          {onglet === "synthese" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-synthese">
              <ClassOverview
                eleves={eleves}
                maquette={maquette}
                matieresConnues={matiereNomMap}
                notes={notes}
                onSaisir={() => setOnglet("notes")}
                trimestres={trimestres}
              />
            </div>
          ) : null}

          {/* Onglet 1 : Notes officielles & Élèves */}
          <fieldset disabled={lectureSeule} className="contents">
          {onglet === "notes" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-notes" className="grid gap-6 xl:grid-cols-12">
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-5">
                <h2 className="text-base font-semibold text-slate-900">
                  Saisir une note officielle
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Seuls les élèves ayant accepté l’invitation et les matières du
                  référentiel de la classe sont éligibles.
                </p>

                {eleves.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                    Aucun élève inscrit activement. Invitez des élèves depuis{" "}
                    <span className="font-semibold">Gestion scolaire</span>.
                  </p>
                ) : maquette.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                    Ajoutez d’abord au moins une matière dans l’onglet{" "}
                    <span className="font-semibold">Référentiel & Équipe</span>.
                  </p>
                ) : (
                  <form
                    onSubmit={soumettreNoteOfficielle}
                    className="mt-4 space-y-3.5"
                  >
                    <div>
                      <label
                        htmlFor="off-eleve"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Élève inscrit
                      </label>
                      <select
                        id="off-eleve"
                        value={noteInscriptionId}
                        onChange={(e) => setNoteInscriptionId(e.target.value)}
                        required
                        className={inputClass}
                      >
                        {eleves.map((el) => (
                          <option
                            key={el.inscription_id}
                            value={el.inscription_id}
                          >
                            {[el.prenom, el.nom].filter(Boolean).join(" ") ||
                              el.email}{" "}
                            ({el.email})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="off-matiere"
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          Matière du référentiel
                        </label>
                        <select
                          id="off-matiere"
                          value={noteMatiereId}
                          onChange={(e) => setNoteMatiereId(e.target.value)}
                          required
                          className={inputClass}
                        >
                          {maquette.map((item) => (
                            <option key={item.id} value={item.matiere_id}>
                              {item.matiere_nom ?? item.matiere_id}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="off-trimestre"
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          Période (optionnelle)
                        </label>
                        <select
                          id="off-trimestre"
                          value={noteTrimestreId}
                          onChange={(e) => setNoteTrimestreId(e.target.value)}
                          className={inputClass}
                        >
                          <option value="">— Aucune —</option>
                          {trimestres.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.nom}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="off-valeur"
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          Note (/20)
                        </label>
                        <input
                          id="off-valeur"
                          type="number"
                          step="0.01"
                          min="0"
                          max="20"
                          value={noteValeur}
                          onChange={(e) => setNoteValeur(e.target.value)}
                          required
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="off-coef"
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          Coefficient
                        </label>
                        <input
                          id="off-coef"
                          type="number"
                          step="0.5"
                          min="0.5"
                          value={noteCoef}
                          onChange={(e) => setNoteCoef(e.target.value)}
                          required
                          className={`${inputClass} tabular-nums`}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="off-type"
                          className="mb-1 block text-xs font-semibold text-slate-700"
                        >
                          Type
                        </label>
                        <input
                          id="off-type"
                          type="text"
                          value={noteType}
                          onChange={(e) => setNoteType(e.target.value)}
                          maxLength={50}
                          required
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="off-commentaire"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Appréciation (optionnelle)
                      </label>
                      <textarea
                        id="off-commentaire"
                        rows={2}
                        value={noteCommentaire}
                        onChange={(e) => setNoteCommentaire(e.target.value)}
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={envoi}
                      className="min-h-10 w-full rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-60"
                    >
                      {envoi ? "Enregistrement…" : "Publier la note officielle"}
                    </button>
                  </form>
                )}
              </section>

              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card xl:col-span-7">
                <h2 className="text-base font-semibold text-slate-900">
                  Notes officielles de la classe
                </h2>
                {notes.length === 0 ? (
                  <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    Aucune note officielle saisie pour cette classe.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-3.5 py-2.5 font-semibold">Élève</th>
                          <th className="px-3.5 py-2.5 font-semibold">Matière</th>
                          <th className="px-3.5 py-2.5 font-semibold">Note</th>
                          <th className="px-3.5 py-2.5 font-semibold">Type</th>
                          <th className="px-3.5 py-2.5 font-semibold">Date</th>
                          <th className="px-3.5 py-2.5 font-semibold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {notes.map((n) => (
                          <tr key={n.id}>
                            <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                              {eleveNomMap.get(n.eleve_id) ?? "Élève"}
                            </td>
                            <td className="px-3.5 py-2.5 text-slate-700">
                              {matiereNomMap.get(n.matiere_id) ?? "Matière"}
                            </td>
                            <td className="px-3.5 py-2.5 font-bold tabular-nums text-indigo-700">
                              {formatNombre.format(n.valeur)} / 20
                            </td>
                            <td className="px-3.5 py-2.5 capitalize text-slate-600">
                              {n.type_evaluation}
                            </td>
                            <td className="px-3.5 py-2.5 tabular-nums text-slate-500">
                              {n.date_evaluation}
                            </td>
                            <td className="px-3.5 py-2.5">
                              <button
                                type="button"
                                disabled={envoi}
                                onClick={() =>
                                  void executer(async () => {
                                    await supprimerNoteOfficielleClasse(
                                      classeId,
                                      n.id,
                                    );
                                    await chargerDetailsClasse(classeId);
                                  }, "Note officielle supprimée.")
                                }
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-red-700 hover:bg-red-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                Supprimer
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {/* Onglet 2 : Référentiel & Équipe */}
          {onglet === "referentiel" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-referentiel" className="grid gap-6 lg:grid-cols-2">
              {/* Maquette pédagogique */}
              <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-4">
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Référentiel de matières (Maquette)
                  </h2>
                  <p className="text-xs text-slate-500">
                    Matières autorisées pour la saisie de notes et l’emploi du
                    temps de cette classe.
                  </p>
                </div>

                <form
                  onSubmit={soumettreMaquette}
                  className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-3"
                >
                  <div className="sm:col-span-2">
                    <label
                      htmlFor="maq-matiere"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Matière
                    </label>
                    <select
                      id="maq-matiere"
                      value={maqMatiereId}
                      onChange={(e) => setMaqMatiereId(e.target.value)}
                      required
                      className={inputClass}
                    >
                      <option value="">— Choisir —</option>
                      {catalogueMatieres.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nom}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="maq-coef"
                      className="mb-1 block text-xs font-semibold text-slate-700"
                    >
                      Coefficient
                    </label>
                    <input
                      id="maq-coef"
                      type="number"
                      step="0.5"
                      min="0.5"
                      value={maqCoef}
                      onChange={(e) => setMaqCoef(e.target.value)}
                      required
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-3 flex gap-2">
                    <input
                      aria-label="Objectifs pédagogiques"
                      value={maqObjectifs}
                      onChange={(e) => setMaqObjectifs(e.target.value)}
                      placeholder="Objectifs (facultatif)"
                      className={inputClass}
                    />
                    <button
                      type="submit"
                      disabled={envoi}
                      className="min-h-10 shrink-0 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                    >
                      Ajouter
                    </button>
                  </div>
                </form>

                {maquette.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-sm text-slate-600">
                      Aucune matière dans le référentiel de la classe.
                    </p>
                    {isAdmin ? (
                      <button
                        type="button"
                        disabled={envoi}
                        onClick={() =>
                          void executer(async () => {
                            const items = await preremplirReferentiel(classeId);
                            setMaquette(items);
                            return `${items.length} matières ajoutées d’après le niveau de la classe.`;
                          }, "Référentiel prérempli.")
                        }
                        className="min-h-10 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        Préremplir d’après le niveau
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                    {maquette.map((item) => (
                      <li
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">
                            {item.matiere_nom ?? item.matiere_id}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">
                            Coef. {item.coefficient}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={envoi}
                          onClick={() =>
                            void executer(async () => {
                              await supprimerMatiereMaquette(classeId, item.id);
                              await chargerDetailsClasse(classeId);
                            }, "Matière retirée du référentiel.")
                          }
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Trimestres officiels + Affectation professeur (admin) */}
              <div className="space-y-6">
                <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-4">
                  <h2 className="text-base font-semibold text-slate-900">
                    Périodes officielles (Trimestres / Semestres)
                  </h2>
                  <form
                    onSubmit={soumettreTrimestre}
                    className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-3"
                  >
                    <div>
                      <label
                        htmlFor="tri-nom"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Nom de la période
                      </label>
                      <input
                        id="tri-nom"
                        value={triNom}
                        onChange={(e) => setTriNom(e.target.value)}
                        placeholder="Trimestre 1"
                        required
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tri-debut"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Début
                      </label>
                      <input
                        id="tri-debut"
                        type="date"
                        value={triDebut}
                        onChange={(e) => setTriDebut(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="tri-fin"
                        className="mb-1 block text-xs font-semibold text-slate-700"
                      >
                        Fin
                      </label>
                      <input
                        id="tri-fin"
                        type="date"
                        value={triFin}
                        onChange={(e) => setTriFin(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button
                        type="submit"
                        disabled={envoi}
                        className="min-h-10 rounded-xl bg-slate-950 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                      >
                        Créer la période
                      </button>
                    </div>
                  </form>

                  {trimestres.length > 0 ? (
                    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                      {trimestres.map((t) => (
                        <li
                          key={t.id}
                          className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm"
                        >
                          <span>
                            <strong className="text-slate-900">{t.nom}</strong>
                            {t.date_debut ? (
                              <span className="ml-2 text-xs text-slate-500">
                                {t.date_debut} → {t.date_fin ?? "…"}
                              </span>
                            ) : null}
                          </span>
                          <button
                            type="button"
                            disabled={envoi}
                            onClick={() =>
                              void executer(async () => {
                                await supprimerTrimestreClasse(classeId, t.id);
                                await chargerDetailsClasse(classeId);
                              }, "Période supprimée.")
                            }
                            className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            Supprimer
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>

                {isAdmin ? (
                  <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-3">
                    <div className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      <h2 className="text-base font-semibold text-slate-900">
                        Ajouter un professeur à cette classe
                      </h2>
                    </div>
                    <p className="text-xs leading-5 text-slate-600">
                      Un professeur ou un admin de l’établissement est ajouté
                      directement. Pour toute autre personne, une invitation l’attend
                      sur son tableau de bord GradeTrack pendant 14 jours. Aucun
                      e-mail ne part : prévenez-la vous-même. Si elle a déjà un
                      compte Élève avec des notes, utilisez une autre adresse.
                    </p>
                    <form
                      onSubmit={soumettreAffectationProf}
                      className="grid gap-3 sm:grid-cols-3"
                    >
                      <input
                        aria-label="Adresse e-mail du professeur"
                        type="email"
                        required
                        value={profEmail}
                        onChange={(e) => setProfEmail(e.target.value)}
                        placeholder="professeur@ecole.fr"
                        className={inputClass}
                      />
                      <input
                        aria-label="Spécialité"
                        value={profSpecialite}
                        onChange={(e) => setProfSpecialite(e.target.value)}
                        placeholder="Spécialité (optionnelle)"
                        className={inputClass}
                      />
                      <button
                        type="submit"
                        disabled={envoi}
                        className="min-h-10 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        Ajouter le professeur
                      </button>
                    </form>
                    {invitationsProf.length > 0 ? (
                      <div className="border-t border-slate-100 pt-3">
                        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Invitations en attente
                        </h3>
                        <ul className="mt-2 space-y-2">
                          {invitationsProf.map((invitation) => (
                            <li
                              key={invitation.id}
                              className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-sm"
                            >
                              <span className="text-slate-800">
                                {invitation.email_invite}
                                {invitation.specialite ? ` — ${invitation.specialite}` : ""}
                              </span>
                              <button
                                type="button"
                                disabled={envoi}
                                onClick={() => void annulerInvitationProf(invitation)}
                                aria-label={`Annuler l’invitation de ${invitation.email_invite}`}
                                className="rounded-lg px-2 py-1 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                              >
                                Annuler
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </section>
                ) : null}
              </div>
            </div>
          ) : null}

          {/* Onglet 3 : Emploi du temps officiel */}
          {onglet === "edt" ? (
            <section role="tabpanel" aria-labelledby="onglet-prof-edt" className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-card space-y-5">
              <div className="flex items-center gap-2.5">
                <GraduationCap className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                <div>
                  <h2 className="text-base font-semibold text-slate-900">
                    Emploi du temps officiel de la classe
                  </h2>
                  <p className="text-xs text-slate-500">
                    Ces horaires sont prioritaires et verrouillés pour les
                    élèves liés ; les conflits éventuels sont signalés dans leur
                    planification.
                  </p>
                </div>
              </div>

              <form
                onSubmit={soumettreCreneauEdt}
                className="grid gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 sm:grid-cols-5"
              >
                <div>
                  <label htmlFor="edt-jour" className="mb-1 block text-xs font-semibold text-slate-700">
                    Jour
                  </label>
                  <select
                    id="edt-jour"
                    value={edtJour}
                    onChange={(e) => setEdtJour(e.target.value)}
                    className={inputClass}
                  >
                    {JOURS.map((j, i) => (
                      <option key={j} value={i + 1}>
                        {j}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edt-matiere" className="mb-1 block text-xs font-semibold text-slate-700">
                    Matière
                  </label>
                  <select
                    id="edt-matiere"
                    value={edtMatiereId}
                    onChange={(e) => setEdtMatiereId(e.target.value)}
                    required
                    className={inputClass}
                  >
                    <option value="">— Matière —</option>
                    {(maquette.length > 0
                      ? maquette.map((m) => ({
                          id: m.matiere_id,
                          nom: m.matiere_nom ?? m.matiere_id,
                        }))
                      : catalogueMatieres
                    ).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.nom}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edt-debut" className="mb-1 block text-xs font-semibold text-slate-700">
                    Début
                  </label>
                  <input
                    id="edt-debut"
                    type="time"
                    value={edtDebut}
                    onChange={(e) => setEdtDebut(e.target.value)}
                    required
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="edt-fin" className="mb-1 block text-xs font-semibold text-slate-700">
                    Fin
                  </label>
                  <input
                    id="edt-fin"
                    type="time"
                    value={edtFin}
                    onChange={(e) => setEdtFin(e.target.value)}
                    required
                    className={inputClass}
                  />
                </div>
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <label htmlFor="edt-salle" className="mb-1 block text-xs font-semibold text-slate-700">
                      Salle
                    </label>
                    <input
                      id="edt-salle"
                      value={edtSalle}
                      onChange={(e) => setEdtSalle(e.target.value)}
                      placeholder="B102"
                      className={inputClass}
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={envoi}
                    className="min-h-10 shrink-0 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                  >
                    Ajouter
                  </button>
                </div>
              </form>

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                {JOURS.map((jourNom, idx) => {
                  const items = edt.filter((c) => c.jour_semaine === idx + 1);
                  return (
                    <div
                      key={jourNom}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-3"
                    >
                      <p className="text-xs font-bold text-slate-800">{jourNom}</p>
                      <div className="mt-2.5 space-y-2">
                        {items.length === 0 ? (
                          <p className="text-xs text-slate-400">Aucun cours</p>
                        ) : (
                          items.map((slot) => (
                            <div
                              key={slot.id}
                              className="rounded-lg border border-indigo-200/80 bg-white p-2.5 text-xs shadow-sm"
                            >
                              <p className="font-semibold text-slate-900">
                                {slot.matiere_nom ?? "Cours"}
                              </p>
                              <p className="mt-0.5 tabular-nums text-indigo-700">
                                {slot.heure_debut.slice(0, 5)}–
                                {slot.heure_fin.slice(0, 5)}
                              </p>
                              {slot.salle ? (
                                <p className="text-[11px] text-slate-500">
                                  Salle {slot.salle}
                                </p>
                              ) : null}
                              <button
                                type="button"
                                disabled={envoi}
                                onClick={() =>
                                  void executer(async () => {
                                    await supprimerCreneauEmploiDuTemps(
                                      classeId,
                                      slot.id,
                                    );
                                    await chargerDetailsClasse(classeId);
                                  }, "Créneau supprimé.")
                                }
                                className="mt-1.5 text-[11px] font-semibold text-red-700 hover:underline"
                              >
                                Supprimer
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
          </fieldset>
        </>
      ) : null}
    </div>
  );
}
