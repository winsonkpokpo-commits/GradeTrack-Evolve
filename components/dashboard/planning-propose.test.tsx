import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PlanningPropose } from "@/components/dashboard/planning-propose";
import * as api from "@/lib/api/planning";
import type { PlanEtude } from "@/lib/api/planification";

vi.mock("@/lib/api/planning");

const seance = (matiere: string, date_session: string, titre = `${matiere} : révision`) => ({
  matiere, titre, date_session, objectif: "Relisez la leçon.", raison: "Pour gagner des points",
  heure_debut: "18:00:00", heure_fin: "18:45:00", lien: "/dashboard/revisions", remplace: null as string | null,
});
const PROPOSITION = {
  date_debut: "2099-01-05", date_fin: "2099-01-11", creneaux_supposes: true, sans_place: [],
  ajustement: null as api.Proposition["ajustement"], seances_faites: 0, seances_prevues: 0,
  seances: [seance("Mathématiques", "2099-01-05"), seance("SVT", "2099-01-06")],
};

describe("PlanningPropose", () => {
  const onChange = vi.fn(() => Promise.resolve());
  beforeEach(() => {
    vi.clearAllMocks();
    const gardes = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (cle: string) => gardes.get(cle) ?? null,
      setItem: (cle: string, valeur: string) => void gardes.set(cle, valeur),
    });
    vi.mocked(api.fetchProposition).mockResolvedValue(PROPOSITION);
    vi.mocked(api.validerPlanning).mockResolvedValue({ id: "p1" } as PlanEtude);
    vi.mocked(api.detaillerPlanning).mockResolvedValue([]);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("n'enregistre que les séances gardées, puis demande les étapes", async () => {
    render(<PlanningPropose onChange={onChange} version="a" />);
    fireEvent.click(await screen.findByRole("checkbox", { name: /SVT/ }));
    expect(screen.getByText(/n’avez pas indiqué vos moments libres/)).toBeInTheDocument();
    expect(api.validerPlanning).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Valider ma séance" }));
    expect(await screen.findByText(/Chaque séance a ses étapes/)).toBeInTheDocument();
    expect(api.validerPlanning).toHaveBeenCalledWith([PROPOSITION.seances[0]]);
    expect(api.detaillerPlanning).toHaveBeenCalledWith("p1");
    expect(onChange).toHaveBeenCalledTimes(2);

    // La séance décochée ne revient pas au passage suivant.
    cleanup();
    render(<PlanningPropose onChange={onChange} version="a" />);
    expect(await screen.findByRole("checkbox", { name: /Mathématiques/ })).toBeChecked();
    expect(screen.queryByRole("checkbox", { name: /SVT/ })).toBeNull();
  });

  it("garde les séances quand Eureka échoue", async () => {
    vi.mocked(api.detaillerPlanning).mockRejectedValue(new Error("panne"));
    render(<PlanningPropose onChange={onChange} version="a" />);
    fireEvent.click(await screen.findByRole("button", { name: "Valider mes 2 séances" }));
    expect(await screen.findByText(/Vos séances sont enregistrées/)).toBeInTheDocument();
  });

  it("explique un refus et laisse réessayer", async () => {
    vi.mocked(api.validerPlanning).mockRejectedValue(new Error("Une autre séance est déjà prévue."));
    render(<PlanningPropose onChange={onChange} version="a" />);
    fireEvent.click(await screen.findByRole("button", { name: "Valider mes 2 séances" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Une autre séance est déjà prévue.");
    expect(screen.getByRole("button", { name: "Valider mes 2 séances" })).toBeEnabled();
  });

  it("recalcule la semaine au rythme choisi et le retient", async () => {
    const { unmount } = render(<PlanningPropose onChange={onChange} version="a" />);
    expect(await screen.findByRole("radio", { name: /Normal/ })).toBeChecked();
    vi.mocked(api.fetchProposition).mockResolvedValue({ ...PROPOSITION, seances: [seance("Anglais", "2099-01-05")] });
    fireEvent.click(screen.getByRole("radio", { name: /Léger/ }));
    expect(await screen.findByRole("checkbox", { name: /Anglais/ })).toBeChecked();
    expect(api.fetchProposition).toHaveBeenLastCalledWith("leger");
    unmount();
    render(<PlanningPropose onChange={onChange} version="a" />);
    expect(await screen.findByRole("radio", { name: /Léger/ })).toBeChecked();
  });

  it("montre la séance manquée et pourquoi la semaine est plus légère", async () => {
    vi.mocked(api.fetchProposition).mockResolvedValue({
      ...PROPOSITION, ajustement: "allege", seances_faites: 1, seances_prevues: 5,
      seances: [{ ...seance("SVT", "2099-01-05"), raison: "Prévue le 2 janvier, pas faite", remplace: "s1" }],
    });
    render(<PlanningPropose onChange={onChange} version="a" />);
    expect(await screen.findByText("Prévue le 2 janvier, pas faite")).toBeInTheDocument();
    expect(screen.getByText(/1 séance sur 5 faite. Celle-ci est plus légère/)).toBeInTheDocument();
  });

  it("oublie toute la proposition d'un geste, sans rien écrire", async () => {
    const { unmount } = render(<PlanningPropose onChange={onChange} version="a" />);
    fireEvent.click(await screen.findByRole("button", { name: "Pas cette fois" }));
    expect(screen.getByRole("heading", { name: "D’accord, pas cette semaine" })).toBeInTheDocument();
    expect(api.validerPlanning).not.toHaveBeenCalled();
    unmount();
    const { container } = render(<PlanningPropose onChange={onChange} version="a" />);
    await vi.waitFor(() => expect(api.fetchProposition).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
