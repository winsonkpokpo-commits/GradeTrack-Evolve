import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NiveauCarnet } from "@/components/carnet/niveau-carnet";
import { choisirNiveau, fetchNiveau } from "@/lib/api/carnets";

vi.mock("@/lib/api/carnets", () => ({ fetchNiveau: vi.fn(), choisirNiveau: vi.fn() }));

const AUTO = { niveau: "bases", choisi: false, conseil: "bases", raison: "Votre dernier quiz : 2 sur 6." } as const;

describe("NiveauCarnet", () => {
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchNiveau).mockResolvedValue(AUTO);
  });

  it("montre le niveau proposé et sa raison", async () => {
    render(<NiveauCarnet actualisation="sources" carnetId="c1" />);
    expect(await screen.findByRole("button", { name: /Revoir les bases/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Votre dernier quiz : 2 sur 6.");
    expect(screen.queryByRole("button", { name: "Laisser GradeTrack choisir" })).toBeNull();
  });

  it("garde le choix de l'élève, puis le rend", async () => {
    vi.mocked(choisirNiveau).mockResolvedValueOnce({ ...AUTO, niveau: "approfondir", choisi: true }).mockResolvedValueOnce(AUTO);
    render(<NiveauCarnet actualisation="sources" carnetId="c1" />);
    fireEvent.click(await screen.findByRole("button", { name: /Approfondir/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Laisser GradeTrack choisir" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Revoir les bases/ })).toHaveAttribute("aria-pressed", "true"));
    expect(vi.mocked(choisirNiveau).mock.calls).toEqual([["c1", "approfondir"], ["c1", null]]);
  });

  it("relit le niveau après un changement d'onglet et dit une erreur", async () => {
    const { rerender } = render(<NiveauCarnet actualisation="quiz" carnetId="c1" />);
    await screen.findByRole("status");
    rerender(<NiveauCarnet actualisation="fiches" carnetId="c1" />);
    await waitFor(() => expect(fetchNiveau).toHaveBeenCalledTimes(2));
    vi.mocked(choisirNiveau).mockRejectedValue(new Error("Panne"));
    fireEvent.click(screen.getByRole("button", { name: /Consolider/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Panne");
    expect(screen.getByRole("button", { name: /Revoir les bases/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("ne montre rien si le niveau est indisponible", async () => {
    vi.mocked(fetchNiveau).mockRejectedValue(new Error("404"));
    const { container } = render(<NiveauCarnet actualisation="sources" carnetId="c1" />);
    await waitFor(() => expect(fetchNiveau).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
