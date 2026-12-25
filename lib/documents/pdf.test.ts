import { beforeEach, describe, expect, it, vi } from "vitest";

import { ressembleAuCours } from "@/lib/documents/pdf";

const { getDocument } = vi.hoisted(() => ({ getDocument: vi.fn() }));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({ getDocument, GlobalWorkerOptions: {} }));

const COURS = "La photosynthèse permet aux plantes vertes de fabriquer leur matière organique grâce à la lumière du soleil, au dioxyde de carbone et à la chlorophylle contenue dans les feuilles ; elles rejettent alors du dioxygène.";
const AUTRE = "Le théorème de Pythagore relie les longueurs des côtés dans chaque triangle rectangle : hypoténuse au carré égale somme des carrés des deux autres côtés, propriété connue depuis Babylone et démontrée ensuite par Euclide.";

const fichier = { arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) } as Blob;
const destroy = vi.fn();
const contient = (...pages: string[]) =>
  getDocument.mockReturnValue({
    promise: Promise.resolve({
      numPages: pages.length,
      getPage: async (n: number) => ({ getTextContent: async () => ({ items: [{ str: pages[n - 1], hasEOL: true }] }) }),
    }),
    destroy,
  });

describe("ressembleAuCours", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reconnaît le cours, même si le PDF est plus long", async () => {
    contient(COURS.toUpperCase(), AUTRE);
    expect(await ressembleAuCours(fichier, [COURS])).toBe(true);
    expect(destroy).toHaveBeenCalled();
  });
  it("repère un autre document", async () => {
    contient(AUTRE);
    expect(await ressembleAuCours(fichier, [COURS])).toBe(false);
  });
  it("ne juge pas un PDF scanné ni un cours sans texte", async () => {
    contient("");
    expect(await ressembleAuCours(fichier, [COURS])).toBeNull();
    contient(COURS);
    expect(await ressembleAuCours(fichier, [])).toBeNull();
  });
  it("signale un PDF qui ne s'ouvre pas", async () => {
    getDocument.mockReturnValue({ promise: Promise.reject(new Error("abîmé")), destroy });
    await expect(ressembleAuCours(fichier, [COURS])).rejects.toThrow("abîmé");
  });
});
