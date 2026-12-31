import { platformCatalog, resetPlatformCatalog } from "./platformCatalog";
import type { PlatformCatalog } from "@/features/platform/usePlatformCatalog";

// RF-PNL-05: o simulado segue as regras do servidor (CA1, CA4, CA5, CA8, CA9).
const list = () => platformCatalog("OWNER", "GET", "/platform/modalities", null, {}).body as PlatformCatalog;
const post = (body: Record<string, unknown>) => platformCatalog("OWNER", "POST", "/platform/modalities", null, body);
const put = (id: string, levels: unknown[]) => platformCatalog("OWNER", "PUT", `/platform/modalities/${id}/default-levels`, id, { levels });
const dismiss = (id: string) => platformCatalog("OWNER", "POST", `/platform/modality-requests/${id}/dismissal`, id, {});
const field = (r: { body?: unknown }) => (r.body as { fields: { field: string }[] }).fields[0].field;
const level = { name: "Branca", color: "#112233", secondaryColor: null, maxDegree: 4, minAge: null, maxAge: null, kids: false };

describe("MSW do catálogo do painel", () => {
  beforeEach(resetPlatformCatalog);

  it("CA1: só o Dono", () => {
    for (const role of ["SUPPORT", undefined]) expect(platformCatalog(role, "GET", "/platform/modalities", null, {}).status).toBe(403);
  });

  it("RN-GRA-01: nove modalidades com padrão e cinco sem; cada padrão passa na gravação", () => {
    const empty = list().modalities.filter((m) => m.levels.length === 0).map((m) => m.name);
    expect(empty).toEqual(["Boxe", "Defesa pessoal", "Kung Fu", "MMA", "Wrestling"]);
    expect(list().modalities.find((m) => m.name === "Jiu-Jitsu")!.levels).toHaveLength(20);
    for (const m of list().modalities.filter((m) => m.levels.length > 0)) expect(put(m.id, m.levels).status, m.name).toBe(204);
  });

  it("CA4: nome curto, longo ou equivalente é recusado em name", () => {
    for (const name of ["", "A", "A".repeat(61), "judo"]) expect(field(post({ name }))).toBe("name");
    expect(post({ name: "Sambo" }).status).toBe(201);
    expect(list().modalities.map((m) => m.name)).toContain("Sambo");
  });

  it("CA5: grava os níveis, lista vazia zera; inválido e inexistente são recusados", () => {
    const judo = list().modalities.find((m) => m.name === "Judô")!.id;
    expect(put(judo, [level]).status).toBe(204);
    expect(field(put(judo, [level, level]))).toBe("levels[1].name");
    expect(field(put(judo, [{ ...level, maxDegree: 11 }]))).toBe("levels[0].maxDegree");
    expect(list().modalities.find((m) => m.id === judo)!.levels).toHaveLength(1);
    expect(put(judo, []).status).toBe(204);
    expect(put("x", []).status).toBe(404);
  });

  it("CA8, CA9: incluir e recusar encerram o pedido; encerrado é 404", () => {
    const [sambo, aikido] = list().requests;
    expect(post({ name: "sambo", requestId: sambo.id }).status).toBe(201);
    expect(dismiss(aikido.id).status).toBe(204);
    expect(list().requests).toEqual([]);
    expect(dismiss(aikido.id).status).toBe(404);
    expect(post({ name: "Aikido", requestId: aikido.id }).status).toBe(404);
  });
});
