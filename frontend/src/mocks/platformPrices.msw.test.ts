import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { platformPrices, publicPrices, resetPlatformPrices } from "./platformPrices";

// RF-PNL-06 (CA1, CA3, CA4, CA6): as regras do simulado são as do servidor.
const body = { baseCents: 20000, seatCents: 0, effectiveFrom: "2026-07-15" };
const field = (r: { body?: unknown }) => (r.body as { fields: { field: string }[] }).fields[0]!.field;
const read = () => platformPrices("OWNER", "GET", null, {}).body as { current: { baseCents: number; effectiveFrom: string | null }; scheduled: { id: string } | null };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-15T15:00:00Z"));
  resetPlatformPrices();
});
afterEach(() => vi.useRealTimers());

describe("platformPrices", () => {
  it("CA1: só o Dono", () => {
    for (const role of ["SUPPORT", undefined]) expect(platformPrices(role, "POST", null, body).status).toBe(403);
    expect(read().scheduled).toBeNull();
  });

  it("CA3: recusa no campo sem gravar; 30 dias e vaga zero valem", () => {
    expect(field(platformPrices("OWNER", "POST", null, { ...body, baseCents: 0 }))).toBe("baseCents");
    expect(field(platformPrices("OWNER", "POST", null, { ...body, seatCents: 1_000_001 }))).toBe("seatCents");
    expect(field(platformPrices("OWNER", "POST", null, { ...body, effectiveFrom: "2026-07-14" }))).toBe("effectiveFrom");
    expect(read().scheduled).toBeNull();
    expect(platformPrices("OWNER", "POST", null, body).status).toBe(201);
  });

  it("CA4, CA6: um programado por vez; cancela antes do início, 409 depois e 404 sem ele", () => {
    platformPrices("OWNER", "POST", null, body);
    expect(platformPrices("OWNER", "POST", null, body).status).toBe(409);
    const id = read().scheduled!.id;
    expect(platformPrices("OWNER", "DELETE", id, {}).status).toBe(204);
    expect(platformPrices("OWNER", "DELETE", id, {}).status).toBe(404);
    platformPrices("OWNER", "POST", null, body);
    vi.setSystemTime(new Date("2026-07-15T15:00:00Z"));
    expect(platformPrices("OWNER", "DELETE", read().scheduled?.id ?? "00000000-0000-0000-0000-d00000000002", {}).status).toBe(409);
    expect(read()).toMatchObject({ current: { baseCents: 20000, effectiveFrom: "2026-07-15" }, scheduled: null });
  });

  it("#1146: o site lê só os dois valores em vigor, com os campos do contrato", () => {
    const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
    expect(Object.keys(publicPrices())).toEqual(openapi.components.schemas.PublicPrices.required);
    platformPrices("OWNER", "POST", null, body);
    expect(publicPrices()).toEqual({ baseCents: 15000, seatCents: 5000 });
    vi.setSystemTime(new Date("2026-07-15T15:00:00Z"));
    expect(publicPrices()).toEqual({ baseCents: 20000, seatCents: 0 });
  });
});
