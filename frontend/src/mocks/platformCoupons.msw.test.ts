import { platformCoupons, resetPlatformCoupons } from "./platformCoupons";

// RF-PNL-12: o mock segue as regras do servidor (CA1, CA3 a CA6).
const base = { code: "NOVO10", kind: "PERCENT", value: 10, cyclesTotal: 3, validUntil: null, maxUses: null };
const field = (r: { body?: unknown }) => (r.body as { fields: { field: string }[] }).fields[0]?.field;
const list = () => platformCoupons("OWNER", "GET", null, false, {}).body as { id: string; code: string; status: string; locked: boolean }[];
const locked = "00000000-0000-0000-0000-00000000c003";

describe("platformCoupons (RF-PNL-12)", () => {
  beforeEach(() => resetPlatformCoupons());

  it("CA1: só o Dono", () => {
    for (const role of ["SUPPORT", undefined]) {
      expect(platformCoupons(role, "GET", null, false, {}).status).toBe(403);
      expect(platformCoupons(role, "POST", null, false, base).status).toBe(403);
    }
  });

  it("CA3, CA4: código repetido e campos inválidos apontam o campo", () => {
    const refused = (over: object) => field(platformCoupons("OWNER", "POST", null, false, { ...base, ...over }));
    expect(refused({ code: "bemvindo10" })).toBe("code");
    expect(refused({ code: "COM ESPACO" })).toBe("code");
    expect(refused({ value: 101 })).toBe("value");
    expect(refused({ cyclesTotal: 121 })).toBe("cyclesTotal");
    expect(refused({ maxUses: 0 })).toBe("maxUses");
    expect(refused({ validUntil: "2000-01-01" })).toBe("validUntil");
    expect(platformCoupons("OWNER", "POST", null, false, { ...base, code: "novo10" }).status).toBe(201);
    expect(list()[0].code).toBe("NOVO10");
  });

  it("CA5: cupom usado trava código, tipo, valor e ciclos; validade e limite mudam", () => {
    const same = { code: "BEMVINDO10", kind: "PERCENT", value: 10, cyclesTotal: 3 };
    expect(field(platformCoupons("OWNER", "PUT", locked, false, { ...same, value: 20 }))).toBe("value");
    expect(platformCoupons("OWNER", "PUT", locked, false, { ...same, maxUses: 5 }).status).toBe(204);
  });

  it("CA6: desativar marca como inativo e id inexistente é 404", () => {
    expect(platformCoupons("OWNER", "POST", locked, true, {}).status).toBe(204);
    expect(list().find((c) => c.id === locked)?.status).toBe("INACTIVE");
    expect(platformCoupons("OWNER", "POST", "nao-existe", true, {}).status).toBe(404);
  });
});
