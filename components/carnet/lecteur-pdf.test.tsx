import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PdfDeSource } from "@/components/carnet/lecteur-pdf";
import { garderPdf, lirePdf } from "@/lib/documents/appareil";
import { chargerPdf } from "@/lib/documents/pdf";

vi.mock("@/lib/documents/appareil", () => ({ garderPdf: vi.fn(), lirePdf: vi.fn() }));
vi.mock("@/lib/documents/pdf", () => ({ chargerPdf: vi.fn() }));

const fichier = new File(["%PDF-1.4"], "cours.pdf", { type: "application/pdf" });
const origine = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");

describe("PdfDeSource", () => {
  beforeAll(() => {
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
      configurable: true,
      value(this: HTMLDialogElement) {
        this.setAttribute("open", "");
      },
    });
    class Observateur {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", Observateur);
    vi.stubGlobal("ResizeObserver", Observateur);
  });
  afterAll(() => {
    if (origine) Object.defineProperty(HTMLDialogElement.prototype, "showModal", origine);
    vi.unstubAllGlobals();
  });
  afterEach(cleanup);
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(garderPdf).mockResolvedValue(undefined);
    vi.mocked(chargerPdf).mockResolvedValue({ promise: Promise.resolve({ numPages: 3 }), destroy: vi.fn() } as never);
  });

  it("ouvre le PDF gardé sur l'appareil", async () => {
    vi.mocked(lirePdf).mockResolvedValue(fichier);
    render(<PdfDeSource sourceId="s1" titre="Cours" />);
    fireEvent.click(await screen.findByRole("button", { name: "Lire le PDF" }));
    expect(await screen.findByText("Page 3 sur 3")).toBeTruthy();
    expect(chargerPdf).toHaveBeenCalledWith(fichier);
    expect(screen.getByRole("button", { name: "Réduire" })).toBeDisabled();
  });

  it("demande le fichier s'il manque, l'ouvre et le garde", async () => {
    vi.mocked(lirePdf).mockResolvedValue(null);
    render(<PdfDeSource sourceId="s1" titre="Cours" />);
    expect(await screen.findByText(/n’est pas sur cet appareil/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("PDF de Cours"), { target: { files: [fichier] } });
    expect(await screen.findByText("Page 1 sur 3")).toBeTruthy();
    expect(garderPdf).toHaveBeenCalledWith("s1", fichier);
  });

  it("explique un PDF illisible", async () => {
    vi.mocked(lirePdf).mockResolvedValue(fichier);
    vi.mocked(chargerPdf).mockRejectedValue(new Error("abîmé"));
    render(<PdfDeSource sourceId="s1" titre="Cours" />);
    fireEvent.click(await screen.findByRole("button", { name: "Lire le PDF" }));
    expect((await screen.findByRole("alert")).textContent).toContain("ne s’ouvre pas");
  });
});
