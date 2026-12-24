import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DemanderPanel, type Echange } from "@/components/carnet/demander-panel";
import { demanderAuCarnet, segmentsReponse, type Citation, type ReponseCarnet } from "@/lib/api/etude";

vi.mock("@/lib/api/etude", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/api/etude")>();
  return { segmentsReponse: original.segmentsReponse, demanderAuCarnet: vi.fn() };
});

const C1: Citation = { numero: 1, passage_id: "p1", source_id: "s1", source_titre: "Électricité", ordre: 1 };
const C3: Citation = { numero: 3, passage_id: "p3", source_id: "s2", source_titre: "Résistances", ordre: 2 };

const REPONSE: ReponseCarnet = {
  trouve: true,
  reponse: "U = R × I [1]. En série, elles s'additionnent [3].",
  citations: [C1, C3],
  utilisations_restantes: 18,
};

function Panneau({ onCitation = vi.fn() }: { onCitation?: (c: Citation) => void }) {
  const [echanges, setEchanges] = useState<Echange[]>([]);
  return <DemanderPanel carnetId="c1" echanges={echanges} onCitation={onCitation} onEchanges={setEchanges} />;
}

describe("DemanderPanel", () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());

  it("pose la question et affiche une réponse citée qui ouvre les passages", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue(REPONSE);
    const onCitation = vi.fn();
    render(<Panneau onCitation={onCitation} />);

    fireEvent.change(screen.getByLabelText("Votre question"), { target: { value: "  C'est quoi la loi d'Ohm ? " } });
    fireEvent.click(screen.getByRole("button", { name: "Demander" }));

    const echanges = await screen.findByRole("list", { name: "Questions et réponses" });
    expect(await within(echanges).findByText(/U = R × I/)).toBeTruthy();
    expect(demanderAuCarnet).toHaveBeenCalledWith("c1", "C'est quoi la loi d'Ohm ?", []);
    expect(within(echanges).getByText("C'est quoi la loi d'Ohm ?")).toBeTruthy();
    expect((screen.getByLabelText("Votre question") as HTMLTextAreaElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Source 3 : Résistances, passage 2" }));
    expect(onCitation).toHaveBeenCalledWith(C3);
    fireEvent.click(screen.getByRole("button", { name: "[1] Électricité, passage 1" }));
    expect(onCitation).toHaveBeenLastCalledWith(C1);

    expect(screen.getByText("Il vous reste 18 utilisations de l’IA aujourd’hui.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Réponse prête.");
  });

  it("envoie avec Entrée, mais pas avec Maj+Entrée ni pendant une composition", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue(REPONSE);
    render(<Panneau />);
    const champ = screen.getByLabelText("Votre question");
    fireEvent.change(champ, { target: { value: "Loi d'Ohm ?" } });

    fireEvent.keyDown(champ, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(champ, { key: "Enter", isComposing: true });
    fireEvent.keyDown(champ, { key: "Enter", keyCode: 229 });
    expect(demanderAuCarnet).not.toHaveBeenCalled();

    fireEvent.keyDown(champ, { key: "Enter" });
    await screen.findByText(/U = R × I/);
    expect(demanderAuCarnet).toHaveBeenCalledTimes(1);
  });

  it("signale clairement quand les sources ne contiennent pas la réponse", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue({
      trouve: false,
      reponse: "Je ne trouve rien sur ce sujet dans vos sources.",
      citations: [],
      utilisations_restantes: null,
    });
    render(<Panneau />);
    fireEvent.change(screen.getByLabelText("Votre question"), { target: { value: "La photosynthèse ?" } });
    fireEvent.click(screen.getByRole("button", { name: "Demander" }));

    expect(await screen.findByText("Je ne trouve rien sur ce sujet dans vos sources.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Réponse prête : rien trouvé dans vos sources.");
    expect(screen.queryByText(/utilisations? de l’IA/)).toBeNull();
  });

  it("affiche l'erreur de l'API sous la question, sans perdre l'échange", async () => {
    vi.mocked(demanderAuCarnet).mockRejectedValue(
      new Error("Vous avez utilisé vos 20 utilisations de l'IA du jour. Elles reviennent demain. (ia_quota_reached)"),
    );
    render(<Panneau />);
    fireEvent.change(screen.getByLabelText("Votre question"), { target: { value: "Loi d'Ohm ?" } });
    fireEvent.click(screen.getByRole("button", { name: "Demander" }));

    expect(await screen.findByText(/20 utilisations de l'IA du jour/, { selector: "li p" })).toBeTruthy();
    expect(screen.getByText("Loi d'Ohm ?")).toBeTruthy();
  });

  it("continue la conversation d'un appui, avec ce qui précède et les passages cités", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValueOnce(REPONSE).mockRejectedValueOnce(new Error("Coupure")).mockResolvedValue(REPONSE);
    render(<Panneau />);
    const exemple = "Quelles sont les définitions à retenir ?";
    fireEvent.click(screen.getByRole("button", { name: exemple }));
    fireEvent.click(await screen.findByRole("button", { name: "Plus simple" }));
    const precedent = { question: exemple, reponse: REPONSE.reponse, passage_ids: ["p1", "p3"] };
    expect(demanderAuCarnet).toHaveBeenLastCalledWith("c1", "Explique plus simplement.", [precedent]);
    expect(await screen.findByText("Coupure", { selector: "li p" })).toBeTruthy();
    // L'échange en erreur n'est pas renvoyé à l'IA.
    fireEvent.change(screen.getByLabelText("Votre question"), { target: { value: "Et en série ?" } });
    fireEvent.click(screen.getByRole("button", { name: "Demander" }));
    expect(demanderAuCarnet).toHaveBeenLastCalledWith("c1", "Et en série ?", [precedent]);
    fireEvent.click(await screen.findByRole("button", { name: "Recommencer" }));
    expect(screen.queryByRole("list", { name: "Questions et réponses" })).toBeNull();
    expect(screen.getByLabelText("Votre question")).toHaveFocus();
  });

  it("n'envoie que les trois derniers échanges", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue(REPONSE);
    render(<Panneau />);
    fireEvent.click(screen.getByRole("button", { name: "Interroge-moi sur ce cours." }));
    for (let i = 2; i <= 5; i++) {
      await vi.waitFor(() => expect(screen.getByRole("button", { name: "Un exemple" })).toBeEnabled());
      fireEvent.click(screen.getByRole("button", { name: "Un exemple" }));
      expect(demanderAuCarnet).toHaveBeenCalledTimes(i);
    }
    expect(vi.mocked(demanderAuCarnet).mock.lastCall?.[2]).toHaveLength(3);
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Un exemple" })).toBeEnabled());
  });

  it("passe en mode réponse quand l'IA interroge", async () => {
    vi.mocked(demanderAuCarnet).mockResolvedValue({ ...REPONSE, reponse: "Que vaut U ?", citations: [], interroge: true });
    render(<Panneau />);
    fireEvent.click(screen.getByRole("button", { name: "Interroge-moi sur ce cours." }));
    const reponse = await screen.findByLabelText("Votre réponse");
    expect(screen.getByRole("status").textContent).toBe("L’IA vous pose une question.");
    expect(screen.queryByRole("button", { name: "Plus simple" })).toBeNull();
    expect(screen.getByRole("button", { name: "Un indice" })).toBeTruthy();
    fireEvent.change(reponse, { target: { value: "R × I" } });
    fireEvent.click(screen.getByRole("button", { name: "Répondre" }));
    expect(demanderAuCarnet).toHaveBeenLastCalledWith("c1", "R × I", [
      { question: "Interroge-moi sur ce cours.", reponse: "Que vaut U ?", passage_ids: [] },
    ]);
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Répondre" })).toBeEnabled());
  });
});

describe("segmentsReponse", () => {
  it("ne transforme en lien que les numéros cités", () => {
    expect(segmentsReponse("A [1] et [2] puis [3].", [C1, C3])).toEqual([
      { texte: "A " },
      { citation: C1 },
      { texte: " et [2] puis " },
      { citation: C3 },
      { texte: "." },
    ]);
  });
});
