import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/session", () => ({
  getSessionUser: mocks.getSessionUser,
}));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    mocks.redirect(path);
    throw new Error(`NEXT_REDIRECT:${path}`);
  },
}));

import DashboardPage from "@/app/dashboard/page";

describe("DashboardPage authentication boundary", () => {
  it("preserves a visible session error when no user is available", async () => {
    mocks.getSessionUser.mockResolvedValue(null);

    await expect(DashboardPage()).rejects.toThrow(
      "NEXT_REDIRECT:/login?auth_error=session",
    );
    expect(mocks.redirect).toHaveBeenCalledWith(
      "/login?auth_error=session",
    );
  });
});
