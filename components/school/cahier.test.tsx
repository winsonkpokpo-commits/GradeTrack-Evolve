import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AnnoncesPanel } from "@/components/school/annonces-panel";
import { CahierPanel } from "@/components/school/cahier-panel";
import { MonCahier } from "@/components/school/mon-cahier";
import * as api from "@/lib/api/cahier";
import * as carnets from "@/lib/api/carnets";
import { styleMatiere } from "@/components/school/pastille-matiere";
import { echeance, jourDeCours, parEcheance, semaineDe } from "@/lib/classe/cahier";

vi.mock("@/lib/api/cahier");
vi.mock("@/lib/api/carnets");

const cahier = (plus: Partial<api.Cahier> = {}): api.Cahier => ({
  matieres: [{ matiere_id: "m1", nom: "Maths" }],
  seances: [],
  documents: [],
  ...plus,
});
const document: api.DocumentFamille = {
  id: "d1", matiere_id: "m1", matiere: "Maths", titre: "Fiche", url: null, contenu: "Le cours", le: "2027-01-10T08:00:00Z",
};
const travail = (plus: Partial<api.Travail> = {}): api.Travail => ({
  id: "t1", matiere: "Maths", travail: "Ex. 3", a_rendre_le: "2027-01-12", donne_le: "2027-01-10", fait: false, ...plus,
});
const taper = (nom: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(nom), { target: { value } });

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 11, 8, 30) });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Cahier de texte du professeur", () => {
  it("ouvre le jour même, demande une date seulement s'il y a du travail, et garde la saisie en cas d'erreur", async () => {
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.enregistrerCahier).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue({ id: "s1" });
    render(<CahierPanel classeId="c1" />);
    expect(await screen.findByRole("button", { name: /lundi 11 janvier, aujourd’hui/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Pour quand ?")).toBeNull();
    taper("Fait en classe", "Fractions");
    taper("À faire à la maison", "Ex. 3");
    fireEvent.click(screen.getByRole("button", { name: "Dans 2 jours" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la séance" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Fractions");
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer la séance" }));
    expect(await screen.findByText(/les élèves voient le travail/)).toBeInTheDocument();
    expect(api.enregistrerCahier).toHaveBeenLastCalledWith("c1", {
      matiere_id: "m1", jour: "2027-01-11", contenu: "Fractions", travail: "Ex. 3", a_rendre_le: "2027-01-13",
    });
  });

  it("reprend la séance déjà écrite ; la direction lit sans formulaire", async () => {
    const seance = {
      id: "s1", matiere_id: "m1", matiere: "Maths", jour: "2027-01-08", contenu: "Aires", travail: null, a_rendre_le: null,
      modifiable: true,
    };
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({ seances: [seance] }));
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "Semaine précédente" }));
    fireEvent.click(screen.getByRole("button", { name: /vendredi 8 janvier : Maths/ }));
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Aires");
    // Une saisie en cours ne se perd pas sans prévenir.
    const confirmer = vi.spyOn(window, "confirm").mockReturnValue(false);
    taper("Fait en classe", "Aires et volumes");
    fireEvent.click(screen.getByRole("button", { name: /jeudi 7 janvier/ }));
    expect(confirmer).toHaveBeenCalled();
    expect(screen.getByLabelText("Fait en classe")).toHaveValue("Aires et volumes");
    cleanup();
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier({ matieres: [], seances: [{ ...seance, modifiable: false }] }));
    render(<CahierPanel classeId="c1" />);
    expect(await screen.findByText("Rien d’écrit pour lundi 11 janvier.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Semaine précédente" }));
    fireEvent.click(screen.getByRole("button", { name: /vendredi 8 janvier : Maths/ }));
    expect(screen.getByText("Aires")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("partage un texte de cours", async () => {
    vi.mocked(api.fetchCahier).mockResolvedValue(cahier());
    vi.mocked(api.ajouterDocument).mockResolvedValue({ id: "d1" });
    render(<CahierPanel classeId="c1" />);
    fireEvent.click(await screen.findByText("Partager un document"));
    taper("Titre", "Fiche");
    fireEvent.click(screen.getByLabelText("Un texte de cours"));
    taper(/Texte, que/, "Le cours");
    fireEvent.click(screen.getByRole("button", { name: "Partager avec la classe" }));
    await waitFor(() =>
      expect(api.ajouterDocument).toHaveBeenCalledWith("c1", { matiere_id: "m1", titre: "Fiche", url: null, contenu: "Le cours" }),
    );
  });
});

describe("Cahier de l'élève et du parent", () => {
  it("fait disparaître un travail coché, permet d'annuler, et le garde si l'envoi échoue", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({
      travaux: [travail(), travail({ id: "t0", travail: "Vieux", fait: true, a_rendre_le: "2027-01-09" })], seances: [], documents: [],
    });
    vi.mocked(api.cocherTravail).mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined).mockRejectedValue(new Error("Coupure"));
    render(<MonCahier />);
    const fait = await screen.findByRole("button", { name: "C’est fait : Maths, Ex. 3" });
    expect(screen.queryByText("Vieux")).toBeNull();
    expect(screen.getByRole("heading", { name: /demain/i })).toBeInTheDocument();
    expect(screen.getByText("1 à faire")).toBeInTheDocument();
    fireEvent.click(fait);
    expect(api.cocherTravail).toHaveBeenCalledWith("t1", true);
    expect(await screen.findByText("Tout est fait, bravo !")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /C’est fait/ })).toBeNull();
    expect(screen.getByText("Déjà fait (1)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(api.cocherTravail).toHaveBeenLastCalledWith("t1", false);
    fireEvent.click(await screen.findByRole("button", { name: /C’est fait/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Coupure");
    expect(screen.getByRole("button", { name: /C’est fait/ })).toBeEnabled();
  });

  it("le parent lit sans cocher ; rien ne s'affiche sans travail", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [travail({ fait: true })], seances: [], documents: [document] });
    render(<MonCahier complet eleveId="e1" />);
    expect(await screen.findByText("Déjà fait (1)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /C’est fait|Remettre/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /carnet/ })).toBeNull();
    cleanup();
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [], seances: [], documents: [document] });
    const { container } = render(<MonCahier />);
    await waitFor(() => expect(api.fetchMonCahier).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });

  it("range un document dans le carnet existant de la matière", async () => {
    vi.mocked(api.fetchMonCahier).mockResolvedValue({ travaux: [], seances: [], documents: [document] });
    vi.mocked(carnets.fetchCarnets).mockResolvedValue([{ id: "k1", titre: "maths " } as carnets.Carnet]);
    render(<MonCahier complet />);
    fireEvent.click(await screen.findByRole("button", { name: "Ajouter à mon carnet : Fiche" }));
    expect(await screen.findByRole("link", { name: /Ouvrir le carnet/ })).toHaveAttribute("href", "/dashboard/carnets/k1");
    expect(carnets.creerCarnet).not.toHaveBeenCalled();
    expect(carnets.ajouterTexte).toHaveBeenCalledWith("k1", { titre: "Fiche", contenu: "Le cours" });
  });

  it("dit l'échéance simplement", () => {
    expect(echeance("2027-01-11")).toBe("pour aujourd’hui");
    expect(echeance("2027-01-15")).toBe("pour vendredi 15 janvier");
    expect(echeance("2027-01-08")).toMatch(/^en retard/);
    expect(parEcheance([travail({ a_rendre_le: "2027-01-08" }), travail()]).map((g) => g.cle)).toEqual(["retard", "2027-01-12"]);
    expect(semaineDe("2027-01-10")).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09"]);
    expect(jourDeCours("2027-01-10")).toBe("2027-01-11");
    expect(styleMatiere("Éducation physique et sportive")).not.toBe(styleMatiere("Physique-Chimie"));
  });
});

describe("Annonces", () => {
  const ecole: api.AnnoncesEcole = {
    etablissement_id: "ec1", etablissement: "École Test", peut_publier: true, classes: [{ id: "c1", nom: "6e A" }],
    niveaux: ["6e"], annonces: [],
  };
  it("la direction publie pour un niveau", async () => {
    vi.mocked(api.fetchAnnonces).mockResolvedValue([ecole]);
    vi.mocked(api.publierAnnonce).mockResolvedValue({ id: "a1" });
    render(<AnnoncesPanel />);
    fireEvent.click(await screen.findByText("Écrire une annonce"));
    taper("Pour qui", "niveau:6e");
    taper("Titre", "Réunion");
    taper("Message", "Samedi");
    fireEvent.click(screen.getByRole("button", { name: "Publier l’annonce" }));
    expect(await screen.findByText(/Annonce publiée/)).toBeInTheDocument();
    expect(api.publierAnnonce).toHaveBeenCalledWith("ec1", { classe_id: null, niveau: "6e", titre: "Réunion", message: "Samedi" });
  });

  it("le professeur lit sans pouvoir publier, et ne voit rien sans annonce", async () => {
    const annonce = { id: "a1", titre: "Réunion", message: "Samedi", classe: null, niveau: null, le: "2027-01-11T07:00:00" };
    vi.mocked(api.fetchAnnonces).mockResolvedValue([
      { ...ecole, peut_publier: false, annonces: [annonce] },
      { ...ecole, etablissement_id: "ec2", etablissement: "Vide", peut_publier: false },
    ]);
    render(<AnnoncesPanel />);
    expect(await screen.findByText(/Toute l’école, aujourd’hui/)).toBeInTheDocument();
    expect(screen.queryByText(/Vide/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
