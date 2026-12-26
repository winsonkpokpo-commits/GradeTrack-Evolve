import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MesExamens } from "@/components/dashboard/mes-examens";
import * as api from "@/lib/api/examens";
import { maintenant } from "@/lib/classe/appel";

vi.mock("@/lib/api/examens");
vi.mock("@/lib/api/notes", () => ({ fetchMatieres: vi.fn(() => Promise.resolve([{ id: "m1", nom: "SVT", code: "SVT" }])) }));

const dans = (jours: number) => {
  const date = new Date();
  date.setDate(date.getDate() + jours);
  return maintenant(date).jour;
};
const examen = (id: string, titre: string, jours: number) => ({ id, titre, date_examen: dans(jours), matiere_nom: null });

describe("MesExamens", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("affiche le décompte de chaque examen", async () => {
    vi.mocked(api.fetchExamens).mockResolvedValue([examen("1", "Oral", 0), examen("2", "Devoir", 1), examen("3", "Examen blanc", 20)]);
    render(<MesExamens />);
    const lignes = (await screen.findAllByRole("listitem")).map((l) => l.textContent);
    expect(lignes[0]).toContain("Aujourd’hui");
    expect(lignes[1]).toContain("Demain");
    expect(lignes[2]).toContain("dans 20 jours");
    // Le jour même, il n'y a plus rien à rappeler.
    expect(screen.getAllByRole("button", { name: /Me rappeler/ })).toHaveLength(2);
  });

  it("note un examen d'un geste puis le retire", async () => {
    vi.mocked(api.fetchExamens).mockResolvedValue([]);
    vi.mocked(api.noterExamen).mockResolvedValue(examen("9", "Examen blanc", 20));
    vi.mocked(api.retirerExamen).mockResolvedValue(undefined);
    const onChange = vi.fn();
    render(<MesExamens onChange={onChange} />);
    fireEvent.click(await screen.findByRole("button", { name: "Examen blanc" }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: dans(20) } });
    fireEvent.change(screen.getByLabelText("Matière"), { target: { value: (await screen.findByRole<HTMLOptionElement>("option", { name: "SVT" })).value } });
    fireEvent.click(screen.getByRole("button", { name: "Noter cet examen" }));
    expect(await screen.findByText("Examen noté. Le planning en tient compte.")).toBeInTheDocument();
    expect(api.noterExamen).toHaveBeenCalledWith({ titre: "Examen blanc", date_examen: dans(20), matiere_id: "m1" });
    fireEvent.click(screen.getByRole("button", { name: "Retirer : Examen blanc" }));
    expect(await screen.findByText("Examen retiré.")).toBeInTheDocument();
    expect(screen.queryByText("dans")).toBeNull();
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("explique un refus", async () => {
    vi.mocked(api.fetchExamens).mockResolvedValue([]);
    vi.mocked(api.noterExamen).mockRejectedValue(new Error("Cet examen est déjà noté à cette date."));
    render(<MesExamens />);
    fireEvent.click(await screen.findByRole("button", { name: "Composition" }));
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: dans(2) } });
    fireEvent.submit(screen.getByRole("button", { name: "Noter cet examen" }).closest("form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent("déjà noté");
  });

  it("sur l'accueil, ne montre que ce qui approche", async () => {
    vi.mocked(api.fetchExamens).mockResolvedValue([examen("1", "Devoir", 3), examen("2", "BAC", 160)]);
    const { unmount } = render(<MesExamens accueil />);
    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
    unmount();
    vi.mocked(api.fetchExamens).mockResolvedValue([]);
    const { container } = render(<MesExamens accueil />);
    await vi.waitFor(() => expect(api.fetchExamens).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
