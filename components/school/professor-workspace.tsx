"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  CalendarClock,
  ChartColumn,
  Check,
  Download,
  FileText,
  GraduationCap,
  Settings2,
  ListChecks,
  NotebookPen,
  PenLine,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

import { CodeClassePanel } from "@/components/school/code-classe-panel";
import { AnneeScolairePanel } from "@/components/school/annee-scolaire-panel";
import { FichesElevesPanel } from "@/components/school/fiches-eleves-panel";
import { ListeClassePanel } from "@/components/school/liste-classe-panel";
import { ChampsNiveauSerie } from "@/components/school/champs-niveau-serie";
import {
  affecterProfesseurClasse,
  ajouterMatiereMaquette,
  annulerInvitationProfesseur,
  creerClasseScolaire,
  creerCreneauEmploiDuTemps,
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
import { EvaluationsPanel } from "@/components/school/evaluations-panel";
import { ProfesseursMatieresPanel } from "@/components/school/professeurs-matieres-panel";
import { fetchProfesseursMatieres, type ProfesseurMatiere } from "@/lib/api/evaluations";
import { AppelDuJour } from "@/components/school/appel-du-jour";
import { AppelPanel } from "@/components/school/appel-panel";
import { CahierPanel } from "@/components/school/cahier-panel";
import { ElevesASurveiller } from "@/components/school/eleves-a-surveiller";
import { ExportsPanel } from "@/components/school/exports-panel";
import { QuizClassePanel } from "@/components/school/quiz-classe-panel";
import { BulletinsPanel } from "@/components/school/bulletins-panel";
import { ClassOverview } from "@/components/school/class-overview";
import { LienMessages } from "@/components/messagerie/lien-messages";
import { AccueilPhoto } from "@/components/ui/accueil-photo";
import { boutonClair, boutonPrincipal } from "@/components/ui/boutons";
import { Onglets } from "@/components/ui/onglets";
import { fonctionDe } from "@/lib/ecole/direction";

const ONGLETS = [
  { id: "synthese" as const, label: "Vue d’ensemble", icone: ChartColumn },
  { id: "appel" as const, label: "Appel", icone: UserCheck },
  { id: "cahier" as const, label: "Cahier de texte", icone: NotebookPen },
  { id: "notes" as const, label: "Notes", icone: PenLine },
  { id: "quiz" as const, label: "Quiz", icone: ListChecks },
  { id: "bulletins" as const, label: "Bulletins", icone: FileText },
  { id: "eleves" as const, label: "Élèves", icone: Users },
  { id: "referentiel" as const, label: "Réglages", icone: Settings2 },
  { id: "edt" as const, label: "Emploi du temps", icone: CalendarClock },
  { id: "exports" as const, label: "Télécharger", icone: Download },
];
type OngletClasse = (typeof ONGLETS)[number]["id"];

/** Classe à afficher, demandée depuis le tableau de bord. */
export type DemandeClasse = { classeId: string; onglet?: OngletClasse };

type ProfessorWorkspaceProps = {
  isAdmin?: boolean;
  demande?: DemandeClasse | null;
  /** Affiché en bas de la vue d'ensemble. */
  annonces?: ReactNode;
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
  "min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20";

const formatNombre = new Intl.NumberFormat("fr-FR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const dateFr = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString("fr-FR");

function messageErreur(cause: unknown): string {
  return cause instanceof Error
    ? cause.message
    : "Une erreur inattendue est survenue.";
}

/** « Aujourd'hui, Mathématiques de 08:00 à 10:00. » : les cours du professeur connecté. */
function coursDuJour(edt: EmploiDuTempsCreneau[], matieres: ProfesseurMatiere[]): string {
  const miennes = new Set(matieres.filter((m) => m.a_moi).map((m) => m.matiere_id));
  // Lundi = 1, dimanche = 7, comme en base.
  const jour = new Date().getDay() || 7;
  const cours = edt
    .filter((c) => c.jour_semaine === jour && c.matiere_id !== null && miennes.has(c.matiere_id))
    .sort((a, b) => a.heure_debut.localeCompare(b.heure_debut));
  if (cours.length === 0) return "Pas de cours avec cette classe aujourd’hui.";
  return `Aujourd’hui, ${cours
    .map((c) => `${c.matiere_nom ?? "cours"} de ${c.heure_debut.slice(0, 5)} à ${c.heure_fin.slice(0, 5)}`)
    .join(", puis ")}.`;
}

export function ProfessorWorkspace({
  isAdmin = false,
  demande = null,
  annonces,
}: ProfessorWorkspaceProps) {
  const choixClasse = useRef<HTMLSelectElement>(null);
  const [classes, setClasses] = useState<ClasseScolaireGeree[]>([]);
  const [etablissements, setEtablissements] = useState<EtablissementAdmin[]>([]);
  const [catalogueMatieres, setCatalogueMatieres] = useState<MatiereOption[]>([]);
  const [classeId, setClasseId] = useState(demande?.classeId ?? "");
  const [onglet, setOnglet] = useState<OngletClasse>(demande?.onglet ?? "synthese");
  const [demandesEntree, setDemandesEntree] = useState(0);

  const [eleves, setEleves] = useState<EleveClasse[]>([]);
  const [maquette, setMaquette] = useState<MaquetteItem[]>([]);
  const [trimestres, setTrimestres] = useState<TrimestreClasse[]>([]);
  const [edt, setEdt] = useState<EmploiDuTempsCreneau[]>([]);
  const [notes, setNotes] = useState<NoteOfficielle[]>([]);
  const [profsMatieres, setProfsMatieres] = useState<ProfesseurMatiere[]>([]);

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
  const [invitationsProf, setInvitationsProf] = useState<InvitationProfesseurClasse[]>([]);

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
      const [elevesData, maqData, triData, edtData, notesData, profsData] =
        await Promise.all([
          fetchElevesClasse(id),
          fetchMaquetteClasse(id),
          fetchTrimestresClasse(id),
          fetchEmploiDuTempsClasse(id),
          fetchNotesOfficiellesClasse(id),
          fetchProfesseursMatieres(id),
        ]);
      setEleves(elevesData);
      setMaquette(maqData);
      setTrimestres(triData);
      setEdt(edtData);
      setNotes(notesData);
      setProfsMatieres(profsData);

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
    // Le bouton pressé sur le tableau de bord a disparu : le focus arrive sur la classe choisie.
    if (demande && !chargement) choixClasse.current?.focus();
  }, [demande, chargement]);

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
        ? `Classe créée : ${classe.referentiel_prerempli} matières et leurs coefficients ajoutés, à ajuster si besoin.`
        : "Classe créée. Ajoutez ses matières dans l’onglet Réglages.";
    }, "Classe créée avec succès.");
  }

  async function soumettreAffectationProf(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!classeId) return;
    const formulaire = event.currentTarget;
    const matieres = new FormData(formulaire).getAll("matieres").map(String);
    await executer(async () => {
      const email = profEmail.trim();
      const resultat = await affecterProfesseurClasse(classeId, {
        email,
        matieres,
      });
      setProfEmail("");
      formulaire.reset();
      if (resultat.resultat === "invite") {
        await chargerInvitationsProf(classeId);
        return `Invitation créée pour ${email}. GradeTrack n’envoie pas d’e-mail : prévenez cette personne. Elle se connecte, ou crée un compte, avec cette adresse, puis accepte sur son tableau de bord.`;
      }
      await chargerDetailsClasse(classeId);
      return "Professeur affecté à la classe.";
    }, "Professeur affecté à la classe.");
  }

  async function annulerInvitationProf(invitation: InvitationProfesseurClasse) {
    await executer(async () => {
      await annulerInvitationProfesseur(invitation.id);
      await chargerInvitationsProf(classeId);
    }, `Invitation pour ${invitation.email_invite} annulée.`);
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
  const notesIsolees = notes.filter((n) => !n.evaluation_id);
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
    <div className="space-y-4">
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
                }}
        />
      ))}

      {/* Un professeur a quelques classes : un bouton chacune. La direction les a toutes : une liste. */}
      {isAdmin ? (
        <div className="flex flex-wrap items-end justify-between gap-4 rounded-3xl bg-indigo-50 p-5 sm:p-7">
          <div className="min-w-60 flex-1">
            <label htmlFor="prof-classe-select" className="mb-1.5 block font-semibold">
              Classe affichée
            </label>
            <select
              id="prof-classe-select"
              ref={choixClasse}
              value={classeId}
              onChange={(e) => setClasseId(e.target.value)}
              className={inputClass}
            >
              {classes.length === 0 ? (
                <option value="">Aucune classe</option>
              ) : (
                classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nom} ({c.niveau}), {c.etablissement_nom}
                    {c.annee_close ? `, ${c.annee_scolaire}, année close` : ""}
                  </option>
                ))
              )}
            </select>
          </div>
          {etablissementsGeres.length > 0 ? (
            <button
              type="button"
              aria-expanded={showCreateClass}
              onClick={() => setShowCreateClass((v) => !v)}
              className={boutonPrincipal}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {showCreateClass ? "Fermer" : "Nouvelle classe"}
            </button>
          ) : null}
        </div>
      ) : classes.length === 0 ? (
        <AccueilPhoto
          photo="mains"
          texte={<p>L’administration de votre école vous ajoute à une classe. Elle s’affichera ici.</p>}
        >
          Pas encore de classe
        </AccueilPhoto>
      ) : classes.length > 1 ? (
        <div aria-label="Choisir la classe" className="flex flex-wrap gap-2" role="group">
          {classes.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={c.id === classeId}
              onClick={() => setClasseId(c.id)}
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-indigo-50 px-5 font-bold text-indigo-900 transition-colors hover:bg-indigo-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-pressed:bg-indigo-900 aria-pressed:text-white"
            >
              {c.id === classeId ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
              {c.nom}
              {c.annee_close ? <span className="text-sm font-normal">{c.annee_scolaire}, close</span> : null}
            </button>
          ))}
        </div>
      ) : null}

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
              className="min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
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
              Préremplir les matières et coefficients habituels pour ce niveau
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
          ) : null}

          <Onglets
            actif={onglet}
            label="Sections de la classe"
            onChange={setOnglet}
            onglets={ONGLETS.map((o) => (o.id === "eleves" ? { ...o, nombre: demandesEntree } : o))}
            prefixe="onglet-prof"
          />

          {/* Toujours monté : le nombre de demandes d'entrée s'affiche sur l'onglet. */}
          <div
            role="tabpanel"
            aria-labelledby="onglet-prof-eleves"
            hidden={onglet !== "eleves"}
          >
            <div className="space-y-4">
              {anneeClose ? null : (
                <CodeClassePanel
                  key={classeId}
                  classeId={classeId}
                  classeNom={classeActive?.nom ?? ""}
                  etablissementNom={classeActive?.etablissement_nom ?? ""}
                  isAdmin={isAdmin && !consultation}
                  onDemandes={setDemandesEntree}
                  onEleveAccepte={() => void chargerDetailsClasse(classeId)}
                />
              )}
              {onglet === "eleves" ? (
                <>
                  <ListeClassePanel key={`liste-${classeId}`} classeId={classeId} eleves={eleves} lectureSeule={lectureSeule} />
                  <FichesElevesPanel key={`fiches-${classeId}`} classeId={classeId} eleves={eleves} lectureSeule={lectureSeule} />
                </>
              ) : null}
            </div>
          </div>

          {chargementClasse ? (
            <p role="status" className="text-sm text-slate-500">
              Chargement des données de la classe…
            </p>
          ) : null}

          {/* Onglet 0 : Vue d'ensemble */}
          {onglet === "synthese" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-synthese" className="space-y-4">
              {isAdmin ? null : (
                <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
                  <AccueilPhoto
                    actions={
                      <>
                        <button type="button" onClick={() => setOnglet("cahier")} className={boutonClair}>
                          <NotebookPen className="h-4 w-4" aria-hidden="true" />
                          Remplir le cahier de texte
                        </button>
                        <LienMessages href="/classe/messages" second texte="Écrire à un parent" />
                      </>
                    }
                    photo="mains"
                    texte={<p>{coursDuJour(edt, profsMatieres)}</p>}
                  >
                    {classeActive?.nom}
                  </AccueilPhoto>
                  <AppelDuJour classeId={classeId} key={`appel-${classeId}`} onOuvrir={() => setOnglet("appel")} />
                </div>
              )}
              <ElevesASurveiller classeId={classeId} key={`signaux-${classeId}`} />
              <ClassOverview
                classeId={classeId}
                eleves={eleves}
                key={classeId}
                maquette={maquette}
                notes={notes}
                onSaisir={() => setOnglet("notes")}
                trimestres={trimestres}
              />
              {annonces}
            </div>
          ) : null}

          {onglet === "appel" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-appel">
              <AppelPanel classeId={classeId} key={classeId} />
            </div>
          ) : null}

          {onglet === "cahier" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-cahier">
              <CahierPanel classeId={classeId} key={classeId} />
            </div>
          ) : null}

          {onglet === "quiz" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-quiz">
              <QuizClassePanel classeId={classeId} key={classeId} />
            </div>
          ) : null}

          {onglet === "exports" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-exports">
              <ExportsPanel classe={classeActive?.nom ?? ""} classeId={classeId} key={classeId} />
            </div>
          ) : null}

          {onglet === "bulletins" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-bulletins">
              <BulletinsPanel
                classeId={classeId}
                key={classeId}
                lectureSeule={lectureSeule}
                onSaisir={() => setOnglet("notes")}
                trimestres={trimestres}
              />
            </div>
          ) : null}

          {/* Onglet 1 : Notes */}
          {onglet === "notes" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-notes" className="space-y-6">
              <EvaluationsPanel
                key={classeId}
                classeId={classeId}
                lectureSeule={lectureSeule}
                matieres={profsMatieres}
                onNotesPubliees={() => {
                  void chargerDetailsClasse(classeId);
                            }}
                trimestres={trimestres}
              />
              {notesIsolees.length > 0 ? (
              <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7">
                <h2 className="text-2xl font-bold">
                  Notes saisies avant les évaluations
                </h2>
                <p className="mt-1 text-sm text-slate-700">
                  Elles ne comptent pas dans les moyennes officielles. Pour les remplacer, le professeur de la matière crée l’évaluation, puis les supprime ici.
                </p>
                  <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500">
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
                        {notesIsolees.map((n) => (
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
                              {lectureSeule || !profsMatieres.some((m) => m.a_moi && m.matiere_id === n.matiere_id) ? (
                                <span className="text-slate-600">Consultation</span>
                              ) : (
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
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
              </section>
              ) : null}
            </div>
          ) : null}

          <fieldset disabled={lectureSeule} className="min-w-0 empty:hidden">
          {/* Onglet 2 : Réglages */}
          {onglet === "referentiel" ? (
            <div role="tabpanel" aria-labelledby="onglet-prof-referentiel" className="grid gap-6 lg:grid-cols-2">
              {/* Maquette pédagogique */}
              <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4">
                <div>
                  <h2 className="text-2xl font-bold">
                    Matières de la classe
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
                      className="min-h-11 shrink-0 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                    >
                      Ajouter
                    </button>
                  </div>
                </form>

                {maquette.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-slate-300 p-4">
                    <p className="text-sm text-slate-600">
                      Aucune matière dans cette classe pour l’instant.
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
                        className="min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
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
                          className="min-h-9 rounded-lg border border-red-200 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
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
                <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4">
                  <h2 className="text-2xl font-bold">
                    Trimestres ou semestres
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
                        className="min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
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
                                du {dateFr(t.date_debut)}{t.date_fin ? ` au ${dateFr(t.date_fin)}` : ""}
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
                            className="min-h-9 rounded-lg border border-red-200 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50"
                          >
                            Supprimer
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </section>

                {isAdmin ? (
                  <ProfesseursMatieresPanel
                    classeId={classeId}
                    lectureSeule={lectureSeule}
                    matieres={profsMatieres}
                    onChange={() => chargerDetailsClasse(classeId)}
                  />
                ) : null}

                {isAdmin ? (
                  <section className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-3">
                    <div className="flex items-center gap-2">
                      <UserPlus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      <h2 className="text-2xl font-bold">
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
                      className="grid gap-3"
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
                      {profsMatieres.length > 0 ? (
                        <fieldset>
                          <legend className="text-sm font-medium text-slate-800">
                            Ses matières dans cette classe
                          </legend>
                          <div className="flex flex-wrap gap-x-5">
                            {profsMatieres.map((m) => (
                              <label key={m.matiere_id} className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-900">
                                <input type="checkbox" name="matieres" value={m.matiere_id} className="h-5 w-5" />
                                {m.matiere_nom}
                                {m.professeur_nom ? ` (${m.professeur_nom})` : ""}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                      ) : null}
                      <button
                        type="submit"
                        disabled={envoi}
                        className="min-h-11 rounded-xl bg-indigo-900 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        Ajouter le professeur
                      </button>
                    </form>
                    {invitationsProf.length > 0 ? (
                      <div className="border-t border-slate-100 pt-3">
                        <h3 className="text-xs font-semibold text-slate-500">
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
                                className="min-h-9 rounded-lg border border-red-200 bg-white px-3 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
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
            <section role="tabpanel" aria-labelledby="onglet-prof-edt" className="rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5">
              <div className="flex items-center gap-2.5">
                <GraduationCap className="h-5 w-5 text-indigo-600" aria-hidden="true" />
                <div>
                  <h2 className="text-2xl font-bold">
                    Emploi du temps de la classe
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
                    className="min-h-11 shrink-0 rounded-xl bg-indigo-900 px-3.5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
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
                          <p className="text-sm text-slate-600">Aucun cours</p>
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
                                className="mt-1.5 inline-flex min-h-8 items-center rounded-lg border border-red-200 bg-white px-2 text-xs font-semibold text-red-700 hover:bg-red-50"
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
