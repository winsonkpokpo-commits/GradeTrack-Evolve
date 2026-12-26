import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { StudentNavigation, StudentTabBar } from "@/components/dashboard/student-navigation";
import { AFaire, annoncerTravailFait } from "@/components/school/a-faire";
import { Destinataires } from "@/components/school/destinataires";
import * as api from "@/lib/api/nouveautes";

vi.mock("@/lib/api/nouveautes");

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

it("signale le travail des professeurs, mène à la liste, et s'efface une fois tout fait", async () => {
  vi.mocked(api.fetchTravaux).mockResolvedValue({ exercices: 2, quiz: 0, rattrapages: 1 });
  const { container } = render(<><AFaire /><AFaire /></>);
  const [exercices] = await screen.findAllByRole("link", { name: "2 exercices" });
  expect(exercices).toHaveAttribute("href", "#titre-mes-exercices");
  expect(screen.getAllByRole("link", { name: "1 séance à reprendre" })[0]).toHaveAttribute("href", "#titre-rattrapages");
  expect(screen.queryByRole("link", { name: /quiz/ })).toBeNull();
  // Demandé une seule fois, même si l'accueil et le menu l'affichent.
  expect(api.fetchTravaux).toHaveBeenCalledTimes(1);
  vi.mocked(api.fetchTravaux).mockResolvedValue({ exercices: 0, quiz: 0, rattrapages: 0 });
  act(() => annoncerTravailFait());
  await waitFor(() => expect(container).toBeEmptyDOMElement());
});

it("n'affiche rien quand le nombre ne se charge pas", async () => {
  vi.mocked(api.fetchTravaux).mockRejectedValue(new Error("x"));
  const { container } = render(<AFaire />);
  await waitFor(() => expect(api.fetchTravaux).toHaveBeenCalled());
  expect(container).toBeEmptyDOMElement();
});

it("met le nombre dans le menu et dans la barre du téléphone", () => {
  render(<><StudentNavigation currentPage="notes" travaux={3} variant="barre" /><StudentTabBar currentPage="notes" onMore={() => {}} travaux={3} /></>);
  expect(screen.getByRole("link", { name: /École\s*3\s*à faire/ })).toHaveAttribute("href", "/ecole");
  expect(screen.getByRole("link", { name: /Accueil\s*3\s*à faire/ })).toHaveAttribute("href", "/dashboard");
});

it("dit au professeur à qui part l'envoi", () => {
  const { rerender } = render(<Destinataires classe={{ nom: "6e A", nombre: 12 }} />);
  expect(screen.getByText("Destinataires : 6e A, 12 élèves")).toBeInTheDocument();
  rerender(<Destinataires classe={{ nom: "6e A", nombre: 0 }} />);
  expect(screen.getByText(/personne ne recevra/)).toBeInTheDocument();
});
