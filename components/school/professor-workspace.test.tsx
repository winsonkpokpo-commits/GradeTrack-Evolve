import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ProfessorWorkspace } from "@/components/school/professor-workspace";
import * as ecoleApi from "@/lib/api/ecole";
import * as evaluationsApi from "@/lib/api/evaluations";
import { fetchMoyennesClasse } from "@/lib/api/moyennes";
import * as notesApi from "@/lib/api/notes";

vi.mock("@/lib/api/ecole", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/ecole")>(
    "@/lib/api/ecole",
  );
  return {
    ...actual,
    fetchClassesScolairesGerees: vi.fn(),
    fetchEtablissementsAdmin: vi.fn(),
    fetchElevesClasse: vi.fn(),
    fetchMaquetteClasse: vi.fn(),
    fetchTrimestresClasse: vi.fn(),
    fetchEmploiDuTempsClasse: vi.fn(),
    fetchNotesOfficiellesClasse: vi.fn(),
    supprimerNoteOfficielleClasse: vi.fn(),
    affecterProfesseurClasse: vi.fn(),
    fetchInvitationsProfesseurClasse: vi.fn(),
    annulerInvitationProfesseur: vi.fn(),
    creerClasseScolaire: vi.fn(),
    preremplirReferentiel: vi.fn(),
  };
});

vi.mock("@/lib/api/evaluations");
vi.mock("@/components/school/eleves-a-surveiller", () => ({ ElevesASurveiller: () => null }));
vi.mock("@/lib/api/moyennes");
vi.mock("@/components/messagerie/non-lus", () => ({ useNonLus: () => 0 }));
vi.mock("@/lib/api/appel", () => ({
  fetchAppel: vi.fn(async () => ({ ouvert: true, matieres: [], eleves: [], seances: [] })),
}));

// Testé à part dans professeurs-matieres.test.tsx.
vi.mock("@/components/school/professeurs-matieres-panel", () => ({ ProfesseursMatieresPanel: () => null }));

// Testé à part dans evaluations.test.tsx.
vi.mock("@/components/school/evaluations-panel", () => ({
  EvaluationsPanel: ({ lectureSeule }: { lectureSeule: boolean }) => (
    <p>Évaluations {lectureSeule ? "en consultation" : "modifiables"}</p>
  ),
}));

// Testé à part dans code-classe.test.tsx.
vi.mock("@/components/school/code-classe-panel", () => ({ CodeClassePanel: () => null }));

// Testé à part dans liste-classe.test.tsx.
vi.mock("@/components/school/liste-classe-panel", () => ({ ListeClassePanel: () => null }));

// Testé à part dans annee-scolaire.test.tsx.
vi.mock("@/components/school/annee-scolaire-panel", () => ({ AnneeScolairePanel: () => null }));

vi.mock("@/lib/api/notes", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api/notes")>(
    "@/lib/api/notes",
  );
  return {
    ...actual,
    fetchMatieres: vi.fn(),
  };
});

describe("ProfessorWorkspace", () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(ecoleApi.fetchClassesScolairesGerees).mockResolvedValue([
      {
        id: "c1",
        etablissement_id: "e1",
        etablissement_nom: "Lycée A",
        nom: "1ère S",
        niveau: "1ère",
        annee_scolaire: "2026-2027",
      },
    ]);
    vi.mocked(ecoleApi.fetchEtablissementsAdmin).mockResolvedValue([]);
    vi.mocked(notesApi.fetchMatieres).mockResolvedValue([
      { id: "m1", nom: "Mathématiques", code: "MAT" },
    ]);
    vi.mocked(ecoleApi.fetchElevesClasse).mockResolvedValue([
      {
        inscription_id: "insc-1",
        liaison_id: "liaison-1",
        eleve_id: "el-1",
        nom: "Dupont",
        prenom: "Lina",
        email: "lina@eleve.fr",
        date_debut: "2026-09-01",
      },
    ]);
    vi.mocked(ecoleApi.fetchMaquetteClasse).mockResolvedValue([
      {
        id: "maq-1",
        etablissement_id: "e1",
        classe_id: "c1",
        matiere_id: "m1",
        matiere_nom: "Mathématiques",
        coefficient: 2,
        objectifs: null,
        annee_scolaire: "2026-2027",
      },
    ]);
    vi.mocked(ecoleApi.fetchTrimestresClasse).mockResolvedValue([
      {
        id: "t1",
        classe_id: "c1",
        nom: "Trimestre 1",
        date_debut: "2026-09-01",
        date_fin: "2026-11-30",
      },
    ]);
    vi.mocked(ecoleApi.fetchEmploiDuTempsClasse).mockResolvedValue([]);
    vi.mocked(ecoleApi.fetchNotesOfficiellesClasse).mockResolvedValue([]);
    vi.mocked(ecoleApi.fetchInvitationsProfesseurClasse).mockResolvedValue([]);
    vi.mocked(fetchMoyennesClasse).mockResolvedValue({
      calendrier: "trimestre", periodes: [], eleves: [], notes_isolees: 0,
      matieres: [{ matiere_id: "m1", nom: "Mathématiques", coefficient: 4, moyenne: null, min: null, max: null, nb_eleves: 0, nb_sous_moyenne: 0 }],
      anomalies: [{ rang: 1, matiere_id: "m1", matiere: "Mathématiques", manque: ["interrogation"], eleves_sans_saisie: 0 }],
    });
    vi.mocked(evaluationsApi.fetchProfesseursMatieres).mockResolvedValue([
      { matiere_id: "m1", matiere_nom: "Mathématiques", professeur_id: "p1", professeur_nom: null, a_moi: true },
    ]);
  });

  it("ne liste à part que les notes saisies hors évaluation", async () => {
    const note = {
      id: "n-1", eleve_id: "el-1", inscription_id: "insc-1", matiere_id: "m1", trimestre_id: "t1",
      valeur: 17, coefficient: 1, date_evaluation: "2026-10-12", type_evaluation: "devoir",
      commentaire: null, saisie_par_utilisateur_id: "prof-1",
    };
    vi.mocked(ecoleApi.fetchNotesOfficiellesClasse).mockResolvedValue([
      note,
      { ...note, id: "n-2", valeur: 9, evaluation_id: "ev-1" },
    ]);
    render(<ProfessorWorkspace />);
    fireEvent.click(await screen.findByRole("tab", { name: "Notes" }));
    expect(screen.getByText("Évaluations modifiables")).toBeInTheDocument();
    expect(await screen.findByText("17,00 / 20")).toBeInTheDocument();
    expect(screen.queryByText("9,00 / 20")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(ecoleApi.supprimerNoteOfficielleClasse).toHaveBeenCalledWith("c1", "n-1"));
  });

  it("ouvre sur les moyennes officielles de la classe", async () => {
    render(<ProfessorWorkspace />);
    const onglet = await screen.findByRole("tab", { name: "Vue d’ensemble" });
    expect(onglet).toHaveAttribute("aria-selected", "true");
    const panneau = await screen.findByRole("tabpanel", { name: "Vue d’ensemble" });
    expect(await within(panneau).findByText("Mathématiques (Période 1)")).toBeInTheDocument();
    expect(fetchMoyennesClasse).toHaveBeenCalledWith("c1", expect.toSatisfy((r) => r === null || r > 0));
  });

  it("mène des anomalies à la saisie des évaluations", async () => {
    render(<ProfessorWorkspace />);

    fireEvent.click(await screen.findByRole("button", { name: "Ouvrir les évaluations" }));

    expect(screen.getByRole("tab", { name: "Notes" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Évaluations modifiables")).toBeInTheDocument();
  });

  it("invite un professeur hors équipe et liste l’invitation en attente", async () => {
    vi.mocked(ecoleApi.affecterProfesseurClasse).mockResolvedValue({
      resultat: "invite",
      professeur_id: null,
      invitation_id: "inv-1",
    });

    render(<ProfessorWorkspace isAdmin />);

    fireEvent.click(await screen.findByRole("tab", { name: "Réglages" }));
    fireEvent.change(screen.getByLabelText("Adresse e-mail du professeur"), {
      target: { value: "nouveau@ecole.fr" },
    });
    vi.mocked(ecoleApi.fetchInvitationsProfesseurClasse).mockResolvedValue([
      {
        id: "inv-1",
        email_invite: "nouveau@ecole.fr",
        specialite: null,
        expire_le: "2027-01-04T00:00:00Z",
        created_at: "2026-12-21T00:00:00Z",
      },
    ]);
    fireEvent.click(await screen.findByRole("checkbox", { name: "Mathématiques" }));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter le professeur" }));

    await waitFor(() =>
      expect(ecoleApi.affecterProfesseurClasse).toHaveBeenCalledWith("c1", {
        email: "nouveau@ecole.fr",
        matieres: ["m1"],
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent(
      "Invitation créée pour nouveau@ecole.fr",
    );
    expect(
      await screen.findByRole("button", {
        name: "Annuler l’invitation de nouveau@ecole.fr",
      }),
    ).toBeInTheDocument();
  });

  it("rend une classe d’année close consultable mais pas modifiable", async () => {
    const classes = await ecoleApi.fetchClassesScolairesGerees();
    vi.mocked(ecoleApi.fetchClassesScolairesGerees).mockResolvedValueOnce(
      classes.slice(0, 1).map((c) => ({ ...c, annee_close: true })),
    );
    render(<ProfessorWorkspace isAdmin />);
    expect(await screen.findByText(/Année 2026-2027 close/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Réglages" }));
    expect(await screen.findByRole("button", { name: "Créer la période" })).toBeDisabled();
  });

  it("crée une classe de 2nde C avec son référentiel prérempli", async () => {
    vi.mocked(ecoleApi.fetchEtablissementsAdmin).mockResolvedValue([
      { id: "e1", nom: "Lycée A", ville: "Cotonou", type_etablissement: "college_prive" },
    ]);
    vi.mocked(ecoleApi.creerClasseScolaire).mockResolvedValue({ id: "c2", referentiel_prerempli: 10 });

    render(<ProfessorWorkspace isAdmin />);

    fireEvent.click(await screen.findByRole("button", { name: "Nouvelle classe" }));
    fireEvent.change(screen.getByLabelText("Nom de la classe"), { target: { value: "2nde C1" } });
    fireEvent.change(screen.getByLabelText("Niveau"), { target: { value: "2nde" } });
    fireEvent.click(screen.getByRole("radio", { name: "C" }));
    fireEvent.click(screen.getByRole("button", { name: "Créer" }));

    await waitFor(() =>
      expect(ecoleApi.creerClasseScolaire).toHaveBeenCalledWith({
        etablissement_id: "e1",
        nom: "2nde C1",
        niveau: "2nde",
        serie: "C",
        appliquer_modele: true,
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("10 matières");
  });

  it("préremplit le référentiel vide d’une classe", async () => {
    vi.mocked(ecoleApi.fetchMaquetteClasse).mockResolvedValue([]);
    vi.mocked(ecoleApi.preremplirReferentiel).mockResolvedValue([
      {
        id: "maq-9",
        etablissement_id: "e1",
        classe_id: "c1",
        matiere_id: "m1",
        matiere_nom: "Mathématiques",
        coefficient: 4,
        objectifs: null,
        annee_scolaire: null,
      },
    ]);

    render(<ProfessorWorkspace isAdmin />);

    fireEvent.click(await screen.findByRole("tab", { name: "Réglages" }));
    fireEvent.click(screen.getByRole("button", { name: "Préremplir d’après le niveau" }));

    await waitFor(() => expect(ecoleApi.preremplirReferentiel).toHaveBeenCalledWith("c1"));
    expect(await screen.findByRole("status")).toHaveTextContent("1 matières ajoutées");
  });

  it("met la classe en consultation pour le surveillant général", async () => {
    vi.mocked(ecoleApi.fetchEtablissementsAdmin).mockResolvedValue([
      { id: "e1", nom: "Lycée A", ville: "Ville", type_etablissement: "lycee", fonction: "surveillant" },
    ]);
    render(<ProfessorWorkspace isAdmin />);
    expect(await screen.findByText(/fonction de surveillant général/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nouvelle classe" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Notes" }));
    expect(screen.getByText("Évaluations en consultation")).toBeInTheDocument();
  });

  it("affiche la classe demandée par le tableau de bord", async () => {
    const [c1] = await ecoleApi.fetchClassesScolairesGerees();
    vi.mocked(ecoleApi.fetchClassesScolairesGerees).mockResolvedValue([c1, { ...c1, id: "c2", nom: "2nde B" }]);
    render(<ProfessorWorkspace demande={{ classeId: "c2", onglet: "eleves" }} isAdmin />);
    const choix = await screen.findByLabelText("Classe affichée");
    expect(choix).toHaveValue("c2");
    await waitFor(() => expect(choix).toHaveFocus());
    expect(screen.getByRole("tab", { name: "Élèves" })).toHaveAttribute("aria-selected", "true");
  });

  it("laisse le professeur passer d’une classe à l’autre d’un geste", async () => {
    const [c1] = await ecoleApi.fetchClassesScolairesGerees();
    vi.mocked(ecoleApi.fetchClassesScolairesGerees).mockResolvedValue([c1, { ...c1, id: "c2", nom: "2nde B" }]);
    render(<ProfessorWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: "2nde B" }));
    expect(screen.getByRole("heading", { level: 2, name: "2nde B" })).toBeInTheDocument();
    await waitFor(() => expect(ecoleApi.fetchElevesClasse).toHaveBeenLastCalledWith("c2"));
  });
});
