import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { FilNouveautes } from "@/components/suivi/fil-nouveautes";
import * as api from "@/lib/api/nouveautes";
import { quand } from "@/lib/suivi/nouveautes";

vi.mock("@/lib/api/nouveautes");

const note = (le: string, plus = {}): api.Nouveaute => ({
  type: "note", eleve_id: "e1", prenom: "Ama", le, matiere: "Maths", evaluation: "devoir", titre: "Devoir surveillé",
  statut: "note", valeur: 8.5, bareme: 20, corrigee: false, ...plus,
});
const fil = (nouveautes: api.Nouveaute[], luLe: string | null = null) =>
  vi.mocked(api.fetchNouveautes).mockResolvedValue({ lu_le: luLe, maintenant: "2027-01-11T12:00:00.123456Z", nouveautes });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.marquerNouveautesLues).mockResolvedValue(undefined);
});
afterEach(cleanup);

it("décrit notes, absences et bulletins, et marque le fil lu", async () => {
  fil([
    { type: "bulletin", eleve_id: "e1", prenom: "Ama", le: "2027-01-11T10:00:00Z", periode: "Trimestre 1", moyenne: 12.5, rang: 2, ex_aequo: true },
    { type: "travail", eleve_id: "e1", prenom: "Ama", le: "2027-01-11T09:30:00Z", matiere: "Maths", travail: "Ex. 3", a_rendre_le: "2027-01-13" },
    { type: "annonce", eleve_id: "e1", prenom: null, le: "2027-01-11T09:20:00Z", titre: "Réunion", message: "Samedi", etablissement: "École Test" },
    { type: "absence", eleve_id: "e1", prenom: "Ama", le: "2027-01-11T09:00:00Z", jour: "2027-01-11", justifie: false, absences: 2, retards: 1, matieres: ["Maths", "Maths", "Anglais"] },
    note("2027-01-10T09:00:00Z", { corrigee: true }),
    note("2027-01-09T09:00:00Z", { statut: "absent", valeur: null }),
  ]);
  render(<FilNouveautes />);
  expect(await screen.findByText("Maths : travail pour mercredi 13 janvier")).toBeInTheDocument();
  expect(screen.getByText(/Samedi/)).toHaveTextContent("École Test");
  expect(await screen.findByText("Bulletin disponible : Trimestre 1")).toBeInTheDocument();
  expect(screen.getByText("Moyenne 12,50/20, rang 2e ex")).toBeInTheDocument();
  expect(screen.getByText("2 cours manqués, 1 retard, lundi 11 janvier")).toBeInTheDocument();
  expect(screen.getByText("Maths, Anglais · à justifier")).toBeInTheDocument();
  expect(screen.getByText("Maths : 8,5/20")).toBeInTheDocument();
  expect(screen.getByText(/note corrigée/)).toBeInTheDocument();
  expect(screen.getByText("Maths : absent, compté 0")).toBeInTheDocument();
  // Première visite : tout n'est pas « nouveau ». Un seul enfant : son prénom est inutile.
  expect(screen.queryByText("Nouveau")).toBeNull();
  expect(screen.queryByText(/Ama/)).toBeNull();
  expect(api.marquerNouveautesLues).toHaveBeenCalledExactlyOnceWith("2027-01-11T12:00:00.123456Z");
});

it("signale ce qui est arrivé depuis la dernière visite, par enfant, sans rien cacher de neuf", async () => {
  const recentes = Array.from({ length: 7 }, (_, i) => note(`2027-01-11T0${8 - i}:00:00Z`, i ? {} : { eleve_id: "e2", prenom: "Koffi" }));
  fil([...recentes, note("2027-01-01T08:00:00Z")], "2027-01-10T00:00:00Z");
  render(<FilNouveautes />);
  expect(await screen.findByText("7 depuis la dernière visite")).toBeInTheDocument();
  expect(screen.getAllByText("Nouveau")).toHaveLength(7);
  expect(screen.getByText(/Koffi ·/)).toBeInTheDocument();
  const anciennes = screen.getByText("Voir plus ancien (1)").closest("details")!;
  expect(within(anciennes).queryByText("Nouveau")).toBeNull();
});

it("n'affiche rien sans nouveauté, et une alerte si le chargement échoue", async () => {
  fil([]);
  const { container } = render(<FilNouveautes />);
  await waitFor(() => expect(api.marquerNouveautesLues).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
  cleanup();
  vi.mocked(api.fetchNouveautes).mockRejectedValue(new Error("x"));
  render(<FilNouveautes />);
  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(api.marquerNouveautesLues).toHaveBeenCalledTimes(1);
});

it("date en mots simples", () => {
  const ici = new Date(2027, 0, 11, 0, 30);
  expect(quand(new Date(2027, 0, 11, 0, 5).toISOString(), ici)).toBe("aujourd’hui");
  expect(quand(new Date(2027, 0, 10, 23, 50).toISOString(), ici)).toBe("hier");
  expect(quand(new Date(2027, 0, 1).toISOString(), ici)).toBe("1 janvier");
});
