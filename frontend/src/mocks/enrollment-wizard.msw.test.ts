import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { concluding } from "./concluding";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701";
const MINOR = "00000000-0000-0000-0000-000000000702";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const FOREIGN_UNIT = "00000000-0000-0000-0000-000000000022"; // id que não é da academia
const FOREIGN_CLASS = "00000000-0000-0000-0000-0000000009ff";
const BJJ_CLASS = "00000000-0000-0000-0000-000000000601";
const BJJ_PLAN = "00000000-0000-0000-0000-000000000602";
const JUDO_KIDS = "00000000-0000-0000-0000-000000000602"; // turma Judô Infantil (4 a 12 anos)
const JUDO_PLAN = "00000000-0000-0000-0000-000000000601";
const bjj = (extra: Record<string, unknown> = {}) => ({ unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000103", primaryClassId: BJJ_CLASS, planId: BJJ_PLAN, ...extra });
// FormData e File do jsdom não passam pelo fetch do Node; o corpo multipart vai montado à mão.
const file = (type: string, size = 10) =>
  fetch(`/api/v1/students/${ADULT}/enrollment/origin-proof`, {
    method: "POST",
    headers: { "Content-Type": "multipart/form-data; boundary=x" },
    body: `--x\r\nContent-Disposition: form-data; name="file"; filename="f.bin"\r\nContent-Type: ${type}\r\n\r\n${"a".repeat(size)}\r\n--x--\r\n`,
  });

describe("nova matrícula x OpenAPI (RF-MAT-01, #67)", () => {
  it("o contrato declara as três rotas e os esquemas", () => {
    for (const [path, codes] of [
      ["/students/{id}/enrollment/preview", ["200", "400", "401", "403", "404", "422"]],
      ["/students/{id}/enrollment/conclude", ["201", "400", "401", "403", "404", "409", "422"]],
      ["/students/{id}/enrollment/origin-proof", ["201", "400", "401", "403", "404", "422"]],
    ] as const) {
      expect(Object.keys(openapi.paths[path].post.responses)).toEqual(expect.arrayContaining([...codes]));
    }
    expect([...openapi.components.schemas.EnrollmentConcluded.required].sort()).toEqual(["charges", "enrollment", "inviteStatus", "studentId", "summary", "termPending"]);
    expect(openapi.components.schemas.OriginProofStored.required).toEqual(["proofKey"]);
  });

  it("sem sessão 401 e Professor 403 nas três rotas", async () => {
    expect((await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj()] })).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj()] })).status).toBe(403);
    expect((await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj()] })).status).toBe(403);
    expect((await file("application/pdf")).status).toBe(403);
  });

  it("a prévia devolve o formato do contrato, o dia do cadastro, a segunda cobrança calculada e não grava nada", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-10T15:00:00Z"));
    try {
      await login("ana@exemplo.com");
      const res = await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj({ benefit: { type: "PERCENT", value: 10, reason: "FAMILY", decidedBy: "Mestre" } })], units: [{ unitId: CENTRO }] });
      expect(res.status).toBe(200);
      const preview = await res.json();
      expect(Object.keys(preview).sort()).toEqual([...openapi.components.schemas.EnrollmentPreview.required].sort());
      expect(Object.keys(preview.modalities[0]).sort()).toEqual([...openapi.components.schemas.EnrollmentPreviewModality.required].sort());
      expect(Object.keys(preview.units[0]).sort()).toEqual([...openapi.components.schemas.EnrollmentPreviewUnit.required].sort());
      expect(preview.modalities[0]).toMatchObject({ planCents: 20000, discountCents: 2000, monthlyCents: 18000, firstCents: 18000, proratedDays: 0, nextDueOn: "2026-07-10" });
      expect(preview.units[0]).toMatchObject({ dueDay: 10, secondDueOn: "2026-07-10" });
      expect((await (await send("GET", `/students/${ADULT}/enrollment`)).json()).status).toBe("NONE");
    } finally {
      vi.useRealTimers();
    }
  });

  it("RN-MAT-26: quem já treina não paga nada agora; a previsão diz quando nasce; sem o total confirmado nada é gravado", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-04-20T15:00:00Z"));
    try {
      await login("ana@exemplo.com");
      const sent = { modalities: [bjj()], units: [{ unitId: CENTRO }], alreadyTraining: true, nextDueOn: "2027-05-12" };
      const preview = await (await send("POST", `/students/${ADULT}/enrollment/preview`, sent)).json();
      expect(preview.units[0]).toMatchObject({ dueDay: 12, feeCents: 0, firstChargeCents: 0 });
      expect(preview.forecast).toEqual({
        count: 1,
        totalCents: 20000,
        charges: [expect.objectContaining({ type: "MONTHLY", dueOn: "2027-05-12", bornOn: "2027-05-02", proratedDays: 0, amountCents: 20000 })],
      });
      for (const [nextDueOn, message] of [[undefined, "informe o próximo vencimento"], ["2027-04-19", "use uma data de hoje em diante"], ["2027-05-22", "use uma data até 21/05/2027"]] as const) {
        const refused = await send("POST", `/students/${ADULT}/enrollment/preview`, { ...sent, nextDueOn });
        expect(refused.status).toBe(422);
        expect((await refused.json()).fields[0]).toMatchObject({ field: "nextDueOn", message: expect.stringContaining(message) });
      }
      for (const confirmedCharges of [undefined, { count: 1, totalCents: 1 }]) {
        const refused = await send("POST", `/students/${ADULT}/enrollment/conclude`, { ...sent, confirmedCharges });
        expect(refused.status).toBe(409);
        expect((await refused.json()).code).toBe("CHARGES_NOT_CONFIRMED");
      }
      expect((await (await send("GET", `/students/${ADULT}/enrollment`)).json()).status).toBe("NONE");
      const done = await concluding(send, `/students/${ADULT}/enrollment/conclude`, sent);
      expect(done.status).toBe(201);
      expect((await done.json()).charges).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("#1269: matrícula em 31/01/2027 vence no dia 28; a segunda cobrança é em 28/02; dueDay e secondDueOn enviados são ignorados", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-31T15:00:00Z"));
    try {
      await login("ana@exemplo.com");
      const sent = await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj({ dueDay: 5 })], units: [{ unitId: CENTRO, secondDueOn: "2027-02-20" }] });
      expect(sent.status).toBe(200);
      expect((await sent.json()).units[0]).toMatchObject({ dueDay: 28, firstDueOn: "2027-01-31", firstChargeCents: 20000, secondDueOn: "2027-02-28" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("#1179 CA13, CA15, #1269: a segunda cobrança é no mês seguinte; bolsa de 100% dá 0, ou o valor do plano se vencer antes de a mensalidade nascer", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await login("ana@exemplo.com");
      const second = async (benefit?: Record<string, unknown>) =>
        (await (await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj(benefit ? { benefit } : {})], units: [] })).json()).units[0];
      vi.setSystemTime(new Date("2027-02-01T15:00:00Z"));
      expect(await second()).toMatchObject({ secondDueOn: "2027-03-01", secondChargeCents: 20000 });
      const free = { type: "PERCENT", value: 100, reason: "FAMILY" };
      expect((await second(free)).secondChargeCents).toBe(0);
      expect((await second({ ...free, validUntil: "2027-02-19" })).secondChargeCents).toBe(0);
      expect((await second({ ...free, validUntil: "2027-02-18" })).secondChargeCents).toBe(20000);
      vi.setSystemTime(new Date("2027-12-31T15:00:00Z"));
      expect((await second()).secondDueOn).toBe("2028-01-28");
    } finally {
      vi.useRealTimers();
    }
  });

  it("#1179: o Administrador matricula aluno novo na unidade dele; unidade que não é da academia é 404, nunca 409", async () => {
    await login("ana@exemplo.com");
    const person = { registeredUnitId: CENTRO, name: "Aluno Novo Fictício", birthDate: "1990-05-10", postalCode: "01001000", street: "Rua Fictícia", number: "1", district: "Centro", city: "Cidade", state: "SP", cpf: "24681357928", email: "novo@ficticia.example", phone: "11987654321" };
    const { id } = await (await send("POST", "/students", person)).json();
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await send("GET", `/students/${id}/enrollment`)).json()).modalities).toHaveLength(0);
    const body = { modalities: [bjj()], units: [{ unitId: CENTRO }] };
    const warnings = await send("GET", `/students/${id}/enrollment/class-warnings?classId=${BJJ_CLASS}`);
    expect(warnings.status).toBe(200);
    expect(Object.keys(await warnings.json()).sort()).toEqual(["ageOutOfRange", "ageRange", "studentAge"]); // issue 1282: só a faixa etária
    expect((await send("GET", `/students/${id}/enrollment/class-warnings?classId=${FOREIGN_CLASS}`)).status).toBe(404);
    expect((await send("POST", `/students/${id}/enrollment/preview`, body)).status).toBe(200);
    for (const path of ["enrollment/preview", "enrollment/conclude", "modalities"]) {
      expect((await send("POST", `/students/${id}/${path}`, { modalities: [bjj({ unitId: FOREIGN_UNIT })] })).status).toBe(404);
    }
    expect((await concluding(send, `/students/${id}/enrollment/conclude`, body)).status).toBe(201);
    expect((await (await send("GET", `/students/${id}/enrollment`)).json()).modalities).toHaveLength(1);
    // já ativo na academia: a unidade de fora continua 404, antes do 409 da modalidade repetida
    expect((await send("POST", `/students/${id}/modalities`, { modalities: [bjj({ unitId: FOREIGN_UNIT })] })).status).toBe(404);
    expect((await send("POST", `/students/${id}/modalities`, { modalities: [bjj()] })).status).toBe(409);
  });

  it("recusas da prévia: isenção sem motivo e sem modalidade", async () => {
    await login("ana@exemplo.com");
    expect((await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [bjj()], units: [{ unitId: CENTRO, feeExempt: true }] })).status).toBe(422);
    expect((await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [] })).status).toBe(400);
  });

  it("conclui no formato do contrato, deixa o aluno ativo, guarda o benefício e a segunda chamada dá 409", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-04T15:00:00Z")); // o menor (2014) tem 12 anos: cabe na turma infantil (RN-MAT-23)
    await login("ana@exemplo.com");
    const judo = { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000104", primaryClassId: JUDO_KIDS, planId: JUDO_PLAN };
    const body = { modalities: [{ ...judo, benefit: { type: "PERCENT", value: 10, reason: "FAMILY", decidedBy: "Mestre" } }], units: [{ unitId: CENTRO }] };
    const done = await concluding(send, `/students/${MINOR}/enrollment/conclude`, body);
    expect(done.status).toBe(201);
    const result = await done.json();
    expect(Object.keys(result).sort()).toEqual([...openapi.components.schemas.EnrollmentConcluded.required].sort());
    expect(result).toMatchObject({ termPending: true, inviteStatus: "MINOR", enrollment: { status: "ACTIVE" } });
    expect((await concluding(send, `/students/${MINOR}/enrollment/conclude`, body)).status).toBe(409);
    expect((await (await send("GET", `/students/${MINOR}/enrollment`)).json()).modalities).toHaveLength(1);
    vi.useRealTimers();
  });

  it("tudo ou nada: plano inexistente não grava nada", async () => {
    await login("ana@exemplo.com");
    expect((await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj(), bjj({ modalityId: "00000000-0000-0000-0000-000000000104", planId: "00000000-0000-0000-0000-00000000dead" })] })).status).toBe(404);
    expect((await (await send("GET", `/students/${ADULT}/enrollment`)).json()).status).toBe("NONE");
  });

  it("comprovante: aceita PDF, recusa outro tipo e acima de 5 MB; a chave vale só para o mesmo aluno", async () => {
    await login("ana@exemplo.com");
    expect((await file("image/gif")).status).toBe(422);
    expect((await file("application/pdf", 5 * 1024 * 1024 + 1)).status).toBe(422);
    const ok = await file("application/pdf");
    expect(ok.status).toBe(201);
    const { proofKey } = await ok.json();
    expect(proofKey).toContain(ADULT);
    const origin = { levelId: "x", degree: 1, proofKey };
    // modalidade sem graduação ligada: a origem é recusada
    expect((await concluding(send, `/students/${MINOR}/enrollment/conclude`, { modalities: [bjj({ origin })] })).status).toBe(422);
  });

  it("#659 CA17: o contrato declara as rotas do rascunho, draftStep no lookup e o 422 de faixa etária", () => {
    const draft = openapi.paths["/enrollment-drafts"];
    expect(Object.keys(draft.get.responses)).toEqual(expect.arrayContaining(["200", "401", "403", "404"]));
    expect(Object.keys(draft.put.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404", "409"]));
    expect(Object.keys(draft.delete.responses)).toEqual(expect.arrayContaining(["204", "401", "403", "404"]));
    expect([...openapi.components.schemas.EnrollmentDraft.required].sort()).toEqual(["data", "step", "updatedAt"]);
    expect(openapi.components.schemas.StudentLookup.required).toContain("draftStep");
    for (const [path, verb] of [["/students/{id}/enrollment/conclude", "post"], ["/students/{id}/enrollment/preview", "post"], ["/students/{id}/modalities", "post"], ["/students/{id}/modalities/{modalityRowId}/class", "put"]] as const) {
      expect(openapi.paths[path][verb].description).toContain("RN-MAT-23");
      expect(Object.keys(openapi.paths[path][verb].responses)).toContain("422");
    }
  });

  it("#659 CA16/CA17: rascunho grava, lê, aparece no lookup, recusa etapa inválida, some no descarte e na conclusão; Professor 403", async () => {
    expect((await send("GET", "/enrollment-drafts?cpf=52998224725")).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", "/enrollment-drafts?cpf=52998224725")).status).toBe(404);
    expect((await send("PUT", "/enrollment-drafts", { cpf: "52998224725", step: "BILLING", data: {} })).status).toBe(400);
    expect((await send("PUT", "/enrollment-drafts", { cpf: "52998224725", step: "STUDENT", data: { x: "a".repeat(64 * 1024) } })).status).toBe(400);
    const saved = await send("PUT", "/enrollment-drafts", { cpf: "52998224725", step: "SUMMARY", data: { modalities: [bjj()] } });
    expect(saved.status).toBe(200);
    const read = await (await send("GET", "/enrollment-drafts?cpf=52998224725")).json();
    expect(Object.keys(read).sort()).toEqual([...openapi.components.schemas.EnrollmentDraft.required].sort());
    expect(read).toMatchObject({ step: "SUMMARY", data: { modalities: [{ primaryClassId: BJJ_CLASS }] } });
    const found = await (await send("GET", "/students/lookup?cpf=52998224725")).json();
    expect(Object.keys(found).sort()).toEqual([...openapi.components.schemas.StudentLookup.required].sort());
    expect(found.draftStep).toBe("SUMMARY");
    expect((await send("DELETE", "/enrollment-drafts?cpf=52998224725")).status).toBe(204);
    expect((await (await send("GET", "/students/lookup?cpf=52998224725")).json()).draftStep).toBeNull();
    await send("PUT", "/enrollment-drafts", { cpf: "52998224725", step: "MODALITIES", data: {} });
    expect((await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj()], units: [{ unitId: CENTRO }] })).status).toBe(201);
    expect((await send("GET", "/enrollment-drafts?cpf=52998224725")).status).toBe(404);
    expect((await send("PUT", "/enrollment-drafts", { cpf: "52998224725", step: "MODALITIES", data: {} })).status).toBe(409);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", "/enrollment-drafts?cpf=52998224725")).status).toBe(403);
  });

  it("#659 CA5: o aluno recém-cadastrado, ainda sem modalidade, recebe a foto do Coordenador e do Administrador e a ficha a mostra", async () => {
    const people = [
      { email: "ana@exemplo.com", link: undefined, cpf: "24681357928" },
      { email: "varios@exemplo.com", link: "00000000-0000-0000-0000-000000000011", cpf: "13579246828" },
    ];
    for (const who of people) {
      await login(who.email, who.link);
      const created = await (await send("POST", "/students", { registeredUnitId: CENTRO, name: "Aluno Novo Fictício", birthDate: "1990-05-10", postalCode: "01001000", street: "Rua Fictícia", number: "1", district: "Centro", city: "Cidade", state: "SP", cpf: who.cpf, email: `novo${who.cpf}@ficticia.example`, phone: "11987654321" })).json();
      const photo = await fetch(`/api/v1/students/${created.id}/photo`, {
        method: "PUT",
        headers: { "Content-Type": "multipart/form-data; boundary=x" },
        body: `--x
Content-Disposition: form-data; name="file"; filename="foto.png"
Content-Type: image/png

${"a".repeat(64)}
--x--
`,
      });
      expect(photo.status).toBe(200);
      expect((await (await send("GET", `/students/${created.id}/record`)).json()).photoUrl).toBeTruthy();
    }
  });

  it("#1281: adulto em turma infantil vê o aviso na prévia; sem confirmação a gravação é 409 e nada é gravado; com ela grava", async () => {
    await login("ana@exemplo.com");
    const judo = { unitId: CENTRO, modalityId: "00000000-0000-0000-0000-000000000104", primaryClassId: JUDO_KIDS, planId: JUDO_PLAN };
    const preview = await send("POST", `/students/${ADULT}/enrollment/preview`, { modalities: [judo], units: [] });
    expect(preview.status).toBe(200);
    const [warning] = (await preview.json()).ageWarnings;
    expect(warning).toEqual({ classId: JUDO_KIDS, studentAge: expect.any(Number), minAge: 4, maxAge: 12 });
    for (const [path, modalities] of [
      ["enrollment/conclude", [judo]],
      ["modalities", [judo]],
      ["modalities", [{ ...judo, ageConfirmations: [{ ...warning, studentAge: warning.studentAge + 1 }] }]],
    ] as const) {
      const res = await send("POST", `/students/${ADULT}/${path}`, { modalities, units: [] });
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe("AGE_RANGE_NOT_CONFIRMED");
      expect(body.fields).toEqual([{ field: "primaryClassId", message: `Fora da faixa etária da turma: ${warning.studentAge} anos, faixa 4 a 12` }]);
    }
    expect((await (await send("GET", `/students/${ADULT}/enrollment`)).json()).status).toBe("NONE");
    const confirmed = await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [{ ...judo, ageConfirmations: [warning] }], units: [{ unitId: CENTRO }] });
    expect(confirmed.status).toBe(201);
  });

  it("#1281: a troca de turma em lote pede a confirmação por aluno; sem ela ninguém muda", async () => {
    await login("ana@exemplo.com");
    expect((await concluding(send, `/students/${ADULT}/enrollment/conclude`, { modalities: [bjj()], units: [{ unitId: CENTRO }] })).status).toBe(201);
    const ranges = await (await send("GET", "/age-ranges")).json();
    const infantil = ranges.items.find((r: { name: string }) => r.name === "Infantil");
    const { head, modality } = await (await send("GET", `/classes/${BJJ_CLASS}`)).json();
    const created = await send("POST", "/classes", { unitId: CENTRO, modalityId: modality.id, ageRangeId: infantil.id, headTeacherId: head.id, schedule: [{ weekday: 5, startsAt: "18:00", endsAt: "19:00" }] });
    expect(created.status).toBe(201);
    const kids = (await created.json()).id as string;
    const { studentAge } = await (await send("GET", `/students/${ADULT}/enrollment/class-warnings?classId=${kids}`)).json();
    const refused = await send("POST", "/students/class-change", { studentIds: [ADULT], classId: kids });
    expect(refused.status).toBe(409);
    expect((await refused.json()).fields).toEqual([{ field: "studentIds[0]", message: `Aluno Adulto Fictício: Fora da faixa etária da turma: ${studentAge} anos, faixa 4 a 12` }]);
    const still = await (await send("GET", `/students/${ADULT}/enrollment`)).json();
    expect(still.modalities[0].primaryClass.id).toBe(BJJ_CLASS);
    const accepted = await send("POST", "/students/class-change", { studentIds: [ADULT], classId: kids, ageConfirmations: [{ studentId: ADULT, studentAge, minAge: 4, maxAge: 12 }] });
    expect(accepted.status).toBe(200);
    expect(await accepted.json()).toEqual({ changed: 1, unchanged: 0 });
  });

  it("issue 1292: \"mesmo endereço\" é nulo sem aluno com endereço e vem do que tem, mesmo que outro venha antes sem", async () => {
    await login("ana@exemplo.com");
    const keys = ["postalCode", "street", "number", "complement", "district", "city", "state"];
    const noAddress = Object.fromEntries(keys.map((k) => [k, null]));
    const erase = (id: string, body: Record<string, unknown>) => send("PUT", `/students/${id}`, { ...body, ...noAddress });
    const lookup = async () => (await send("GET", "/guardians/lookup?cpf=98765432100")).json();
    const first = await (await send("GET", `/students/${MINOR}`)).json();
    expect((await lookup()).address).not.toBeNull();
    expect((await erase(MINOR, first)).status).toBe(200);
    const alone = await lookup();
    expect(alone.address).toBeNull();
    expect(alone.email).toBeTruthy();
    expect(alone.phone).toBeTruthy();
    const sibling = await send("POST", "/students", {
      registeredUnitId: CENTRO, name: "Irmão Novo", birthDate: "2018-04-05", postalCode: "01001000", street: "Rua do Irmão", number: "7", district: "Centro", city: "Rio", state: "RJ",
      guardians: [{ name: "Responsável Um Fictício", cpf: "987.654.321-00", email: "responsavel1@alfa.test", phone: "21900000011", financial: true }],
    });
    expect(sibling.status).toBe(201);
    expect((await lookup()).address.street).toBe("Rua do Irmão");
  });
});
