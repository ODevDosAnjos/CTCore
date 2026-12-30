import { consultaInvalida } from "./consultaInvalida";

const json = { "Content-Type": "application/json" };
const entrar = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const ler = async (caminho: string) => {
  const r = await fetch(`/api/v1${caminho}`);
  return { status: r.status, campo: r.status >= 400 ? (await r.json()).fields[0]?.field : undefined };
};

// #1194 (CTR-07): as consultas que o servidor de verdade recusou e o mock aceitava.
const RECUSADAS: [string, number][] = [
  ...["from=ontem", "area=XYZ", "page=0", "size=1"].map((q): [string, number] => [`/audit?${q}`, 422]),
  ["/audit?actorId=abc", 400],
  ...["from=ontem", "status=XYZ", "kind=XYZ", "page=0", "size=1"].map((q): [string, number] => [`/emails?${q}`, 422]),
  ...["/benefits", "/classes", "/graduations", "/plans", "/teachers"].map((r): [string, number] => [`${r}?modalityId=abc`, 400]),
  ["/classes?sort=zzz,asc", 400],
  ["/teachers?sort=zzz,asc", 400],
  ...["/imports/batches", "/payment-proofs", "/portal-requests"].flatMap((r) => ["page=0", "size=1"].map((q): [string, number] => [`${r}?${q}`, 400])),
  ["/imports/batches?unitId=abc", 400],
  ["/payables?category=XYZ", 400],
];

describe("consulta inválida no mock", () => {
  it.each(RECUSADAS)("CA7: GET %s responde %i com o campo", async (caminho, status) => {
    await entrar("ana@exemplo.com");
    expect(await ler(caminho)).toEqual({ status, campo: caminho.split("?")[1].split("=")[0] });
  });

  it("CA8: sem sessão 401 e sem permissão 403, mesmo com a consulta inválida", async () => {
    expect((await ler("/classes?modalityId=abc")).status).toBe(401);
    await entrar("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await ler("/classes?modalityId=abc")).status).toBe(403);
  });
});

describe("consultaInvalida", () => {
  const conferir = (rota: string, q: string) => consultaInvalida(rota, new URLSearchParams(q));
  const ID = "00000000-0000-0000-0000-000000000021";

  it("aceita ausente, vazio, parâmetro fora do contrato, rota sem regra e consulta válida", () => {
    for (const q of ["", "modalityId=&page=", "days=60", "unitId=abc", `modalityId=${ID},${ID}&sort=name,desc&page=2&size=50&weekday=7`]) expect(conferir("/classes", q)).toBeNull();
    expect(conferir("/plans", "validOtherUnits=true")).toBeNull();
    expect(conferir("/units/current", "page=abc")).toBeNull();
  });

  it("recusa número malformado, data que não existe, faixa, lista longa e item inválido da lista", () => {
    expect(conferir("/audit", "page=abc")).toMatchObject({ status: 400, field: "page" });
    for (const data of ["2026-02-30", "1899-12-31", "2200-01-01"]) expect(conferir("/charges", `from=${data}`), data).toMatchObject({ status: 400, field: "from" });
    for (const data of ["1900-01-01", "2199-12-31"]) expect(conferir("/charges", `from=${data}`), data).toBeNull();
    expect(conferir("/classes", "weekday=1,9")).toMatchObject({ status: 400, field: "weekday" });
    expect(conferir("/classes", `modalityId=${ID},abc`)).toMatchObject({ status: 400, field: "modalityId" });
    expect(conferir("/classes", `modalityId=${Array(51).fill(ID).join()}`)).toMatchObject({ status: 400, message: "no máximo 50 valores" });
    expect(conferir("/no-class-days/preview", `classIds=${ID}&classIds=abc`)).toMatchObject({ status: 400, field: "classIds" });
  });

  it("a única exceção é o id de aula do mock", () => {
    expect(conferir("/students/simple", "lessonId=turma-2026-01-05-19:00")).toBeNull();
    expect(conferir("/students/simple", "classId=turma")).toMatchObject({ status: 400, field: "classId" });
  });
});
