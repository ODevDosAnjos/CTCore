import { describe, expect, it } from "vitest";
import { portaDoE2e } from "../../playwright.porta";

describe("portaDoE2e (#932)", () => {
  const a = "D:\\VSCode\\Workspace\\ctcore\\.claude\\worktrees\\um\\frontend";
  const b = "D:\\VSCode\\Workspace\\ctcore\\.claude\\worktrees\\dois\\frontend";

  it("CA1: fora do CI, fica em 5200-5299 e é estável por pasta", () => {
    const p = portaDoE2e({}, a);
    expect(p).toBeGreaterThanOrEqual(5200);
    expect(p).toBeLessThanOrEqual(5299);
    expect(portaDoE2e({}, a)).toBe(p);
    expect(portaDoE2e({}, b)).not.toBe(p);
  });

  it("ignora barras e caixa do caminho", () => {
    expect(portaDoE2e({}, a)).toBe(portaDoE2e({}, a.replace(/\\/g, "/").toUpperCase()));
  });

  it("CA2: E2E_PORT vale fora do CI; inválida é ignorada", () => {
    expect(portaDoE2e({ E2E_PORT: "5250" }, a)).toBe(5250);
    expect(portaDoE2e({ E2E_PORT: "abc" }, a)).toBe(portaDoE2e({}, a));
  });

  it("CA3: no CI a porta é 5173, mesmo com E2E_PORT", () => {
    expect(portaDoE2e({ CI: "true", E2E_PORT: "5250" }, a)).toBe(5173);
  });
});
