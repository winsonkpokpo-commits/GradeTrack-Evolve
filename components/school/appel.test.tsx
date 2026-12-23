import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AbsencesEcole } from "@/components/school/absences-ecole";
import { AppelPanel } from "@/components/school/appel-panel";
import { MesAbsences } from "@/components/school/mes-absences";
import * as api from "@/lib/api/appel";
import { heuresManquees, maintenant, seanceAOuvrir } from "@/lib/classe/appel";

vi.mock("@/lib/api/appel");
vi.mock("@/lib/api/ecole", () => ({
  fetchEtablissementsAdmin: vi.fn(async () => [{ id: "ec1", nom: "École Test" }]),
}));

const seance = (debut: string, fin: string, plus: Partial<api.SeanceAppel> = {}): api.SeanceAppel => ({
  matiere_id: "m1", matiere: "Maths", heure_debut: debut, heure_fin: fin, appel_id: null, auteur: null,
  modifiable: true, absences: [], ...plus,
});
const jour = (plus: Partial<api.AppelJour> = {}): api.AppelJour => ({
  ouvert: true,
  matieres: [{ matiere_id: "m1", nom: "Maths" }],
  eleves: [
    { inscription_id: "i1", nom: "agbo", prenom: "Ama" },
    { inscription_id: "i2", nom: "zinsou", prenom: "Koffi" },
  ],
  seances: [seance("08:00", "10:00")],
  ...plus,
});
const absence = (plus: Partial<api.Absence> = {}): api.Absence => ({
  appel_id: "a1", inscription_id: "i1", nom: "agbo", prenom: "Ama", classe_id: "c1", classe: "6e A",
  jour: "2027-01-11", heure_debut: "08:00", heure_fin: "10:00", matiere: "Maths", statut: "absent",
  justifie: false, motif: null, ...plus,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2027, 0, 11, 8, 30) });
  vi.mocked(api.fetchAppel).mockResolvedValue(jour());
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Appel", () => {
  it("choisit la séance en cours, sinon la dernière sans appel", () => {
    const s = [seance("08:00", "10:00"), seance("10:00", "12:00", { modifiable: false }), seance("15:00", "17:00")];
    expect(seanceAOuvrir(s, "08:00")).toBe(s[0]);
    expect(seanceAOuvrir(s, "10:30")).toBe(s[0]);
    expect(seanceAOuvrir(s, "16:00")).toBe(s[2]);
    expect(seanceAOuvrir(s, "07:00")).toBeNull();
    expect(maintenant()).toEqual({ jour: "2027-01-11", heure: "08:30" });
    expect(heuresManquees([absence(), absence({ statut: "retard" }), absence({ heure_fin: "09:30" })])).toBe(3.5);
  });

  it("ouvre la séance en cours et n'envoie que les absents et retards", async () => {
    render(<AppelPanel classeId="c1" />);
    expect(await screen.findByRole("button", { name: "Enregistrer : tous présents" })).toBeInTheDocument();
    expect(api.fetchAppel).toHaveBeenCalledWith("c1", "2027-01-11");
    const absent = screen.getByRole("button", { name: "AGBO Ama : absent" });
    fireEvent.click(absent);
    fireEvent.click(screen.getByRole("button", { name: "ZINSOU Koffi : absent" }));
    // Un seul état par élève ; toucher deux fois remet présent.
    fireEvent.click(screen.getByRole("button", { name: "AGBO Ama : en retard" }));
    expect(absent).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "ZINSOU Koffi : absent" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer : 1 retard" }));
    expect(await screen.findByText("Appel enregistré : 1 retard.")).toBeInTheDocument();
    expect(api.enregistrerAppel).toHaveBeenCalledWith("c1", {
      matiere_id: "m1", jour: "2027-01-11", heure_debut: "08:00", heure_fin: "10:00",
      absences: [{ inscription_id: "i1", statut: "retard" }],
    });
    expect(screen.queryByRole("button", { name: /^Enregistrer/ })).toBeNull();
  });

  it("garde la saisie quand l'envoi échoue", async () => {
    vi.mocked(api.enregistrerAppel).mockRejectedValueOnce(new Error("coupure"));
    render(<AppelPanel classeId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: "AGBO Ama : absent" }));
    fireEvent.click(screen.getByRole("button", { name: "Enregistrer : 1 absent" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("coupure");
    expect(screen.getByRole("button", { name: "AGBO Ama : absent" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Enregistrer : 1 absent" })).toBeEnabled();
  });

  it("permet une séance hors emploi du temps", async () => {
    vi.mocked(api.fetchAppel).mockResolvedValue(jour({ seances: [] }));
    render(<AppelPanel classeId="c1" />);
    expect(await screen.findByLabelText("Début")).toHaveValue("08:00");
    fireEvent.change(screen.getByLabelText("Fin"), { target: { value: "07:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la liste" }));
    expect(screen.getByRole("alert")).toHaveTextContent("doit suivre");
    fireEvent.change(screen.getByLabelText("Fin"), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Ouvrir la liste" }));
    expect(screen.getByRole("heading", { name: "Maths · 08:00 – 09:00" })).toHaveFocus();
  });

  it("montre sans modifier l'appel d'un collègue ou d'une période close", async () => {
    vi.mocked(api.fetchAppel).mockResolvedValue(
      jour({
        ouvert: false,
        seances: [seance("08:00", "10:00", { appel_id: "a1", auteur: "Prof Test", modifiable: false, absences: [{ inscription_id: "i1", statut: "absent", justifie: false }] })],
      }),
    );
    render(<AppelPanel classeId="c1" />);
    expect(await screen.findByText(/Appel fait par Prof Test : 1 absent/)).toBeInTheDocument();
    expect(screen.getByText(/ne se modifie plus/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /l’appel/ })).toBeNull();
  });
});

describe("Suivi des absences", () => {
  it("justifie en une fois la journée d'un élève", async () => {
    const lignes = [absence(), absence({ appel_id: "a2", heure_debut: "10:00", heure_fin: "12:00" })];
    vi.mocked(api.fetchAbsencesEcole).mockResolvedValueOnce(lignes);
    render(<AbsencesEcole />);
    const formulaire = await screen.findByRole("form", { name: "Justifier : AGBO Ama" });
    vi.mocked(api.fetchAbsencesEcole).mockResolvedValue(lignes.map((l) => ({ ...l, justifie: true, motif: "Malade" })));
    fireEvent.change(within(formulaire).getByLabelText(/Motif/), { target: { value: " Malade " } });
    fireEvent.click(within(formulaire).getByRole("button", { name: "Justifier" }));
    expect(await screen.findByRole("button", { name: "Retirer la justification de AGBO Ama" })).toBeInTheDocument();
    expect(api.justifierAbsences).toHaveBeenCalledWith(lignes, true, "Malade");
    expect(api.fetchAbsencesEcole).toHaveBeenLastCalledWith("ec1", "2027-01-11", "2027-01-11");
  });

  it("montre à la famille ses absences, et rien s'il n'y en a pas", async () => {
    vi.mocked(api.fetchMesAbsences).mockResolvedValueOnce([]);
    const { container } = render(<MesAbsences />);
    await waitFor(() => expect(api.fetchMesAbsences).toHaveBeenCalledWith(undefined));
    expect(container).toBeEmptyDOMElement();
    cleanup();
    vi.mocked(api.fetchMesAbsences).mockResolvedValueOnce([absence(), absence({ jour: "2027-01-10", justifie: true, motif: "Malade" })]);
    render(<MesAbsences eleveId="e1" />);
    expect(await screen.findByText(/4 h d’absence au total\. 1 à justifier/)).toBeInTheDocument();
    expect(screen.getByText("Justifié : Malade")).toBeInTheDocument();
  });
});
