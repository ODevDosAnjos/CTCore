import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const login = async (email: string, linkId?: string) => {
  await fetch("/api/v1/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email, password: "segredo123" }) });
  if (linkId) await fetch("/api/v1/auth/session/link", { method: "PUT", headers: json, body: JSON.stringify({ linkId }) });
};
const send = (method: string, path: string, body?: unknown) =>
  fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const ADULT = "00000000-0000-0000-0000-000000000701";
const MINOR = "00000000-0000-0000-0000-000000000702";
const GUARDIAN = "00000000-0000-0000-0000-000000000801";
const CENTRO = "00000000-0000-0000-0000-000000000021";
const FOREIGN_UNIT = "00000000-0000-0000-0000-000000000022"; // id que não é da academia
const adultBody = (extra: Record<string, unknown> = {}) => ({
  registeredUnitId: CENTRO, name: "Novo Aluno", birthDate: "1991-02-03", postalCode: "01001-000", street: "Rua", number: "5", district: "Centro", city: "Rio", state: "rj",
  cpf: "111.444.777-35", email: "novo@alfa.test", phone: "(21) 91234-5678", ...extra,
});
const guardian = (extra: Record<string, unknown> = {}) => ({ name: "Resp Dois", cpf: "123.456.789-09", email: "resp2@alfa.test", phone: "21987654321", ...extra });
const minorBody = (extra: Record<string, unknown> = {}) => ({ ...adultBody({ name: "Menor Novo", birthDate: "2018-04-05", cpf: null, email: null, phone: null }), ...extra });

describe("alunos e responsáveis x OpenAPI (RF-ALU-01, CA23)", () => {
  it("o contrato declara as rotas e os esquemas do servidor", () => {
    expect(Object.keys(openapi.paths["/students"].post.responses)).toEqual(expect.arrayContaining(["201", "400", "401", "403", "409"]));
    expect(Object.keys(openapi.paths["/students/lookup"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(Object.keys(openapi.paths["/students/{id}/guardians/{guardianId}/invite"].post.responses)).toEqual(expect.arrayContaining(["204", "404", "409", "429"]));
    expect(Object.keys(openapi.paths["/portal/students"].get.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
    expect(openapi.components.schemas.Error.properties.code.enum).toEqual(
      expect.arrayContaining(["STUDENT_CPF_EXISTS", "STUDENT_POSSIBLE_DUPLICATE", "MINOR_NEEDS_GUARDIAN", "GUARDIAN_LIMIT", "GUARDIAN_CONFLICT"]),
    );
  });

  it("sem sessão 401; Professor e portal 403; Administrador só alcança a unidade dele (404 fora, 403 ao cadastrar fora)", async () => {
    expect((await send("GET", `/students/${ADULT}`)).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", `/students/${ADULT}`)).status).toBe(403);
    expect((await send("POST", "/students", adultBody())).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("GET", `/students/${ADULT}`)).status).toBe(200);
    expect((await send("POST", "/students", adultBody({ registeredUnitId: FOREIGN_UNIT }))).status).toBe(400);
    await login("ana@exemplo.com");
    const other = await (await send("POST", "/students", adultBody())).json();
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("GET", `/students/${other.id}`)).status).toBe(200);
  });

  it("cria o adulto no formato de StudentDetail (CPF e telefone só com dígitos); ignora campo de saúde", async () => {
    await login("ana@exemplo.com");
    const res = await send("POST", "/students", adultBody({ bloodType: "O+" }));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(Object.keys(data).sort()).toEqual([...openapi.components.schemas.StudentDetail.required].sort());
    expect(data).toMatchObject({ cpf: "11144477735", phone: "21912345678", minor: false, state: "RJ", guardians: [] });
    expect(data).not.toHaveProperty("bloodType");
    expect(await (await send("GET", `/students/${data.id}`)).json()).toEqual(data);
  });

  it("valida o cadastro: nome, CPF, adulto sem CPF, menor sem responsável, financeiro e limite", async () => {
    await login("ana@exemplo.com");
    for (const body of [adultBody({ name: "A" }), adultBody({ cpf: "111.111.111-11" }), adultBody({ cpf: "" }), adultBody({ birthDate: "2999-01-01" }), minorBody()]) {
      expect((await send("POST", "/students", body)).status).toBe(400);
    }
    expect((await send("POST", "/students", minorBody({ guardians: [guardian(), guardian({ cpf: "98765432100", email: "outro@alfa.test" })] }))).status).toBe(400);
    expect((await send("POST", "/students", minorBody({ guardians: [guardian({ financial: true }), guardian({ financial: true, cpf: "98765432100", email: "outro@alfa.test" })] }))).status).toBe(400);
    const made = await send("POST", "/students", minorBody({ guardians: [guardian()] }));
    expect(made.status).toBe(201);
    const data = await made.json();
    expect(data).toMatchObject({ minor: true, guardians: [{ name: "Resp Dois", financial: true, access: "PENDING" }] });
    expect(Object.keys(data.guardians[0]).sort()).toEqual([...openapi.components.schemas.StudentGuardianRow.required].sort());
  });

  it("CPF repetido dá 409 com id, nome e foto; nome e nascimento iguais avisam e confirmDuplicate cria; busca por CPF devolve só id, nome, foto e situação", async () => {
    await login("ana@exemplo.com");
    const same = await send("POST", "/students", adultBody({ cpf: "529.982.247-25" }));
    expect(same.status).toBe(409);
    const error = await same.json();
    expect(error.code).toBe("STUDENT_CPF_EXISTS");
    expect(error.fields.map((f: { field: string }) => f.field)).toEqual(["id", "name", "photoUrl"]);
    const warn = minorBody({ name: "ALUNO MENOR FICTICIO", birthDate: "2014-05-02", guardians: [guardian()] });
    expect((await (await send("POST", "/students", warn)).json()).code).toBe("STUDENT_POSSIBLE_DUPLICATE");
    expect((await send("POST", "/students", { ...warn, confirmDuplicate: true })).status).toBe(201);
    const found = await (await send("GET", "/students/lookup?cpf=52998224725")).json();
    expect(found).toEqual({ id: ADULT, name: "Aluno Adulto Fictício", photoUrl: null, draftStep: null });
    expect((await send("GET", "/students/lookup?cpf=11144477735")).status).toBe(404);
    expect((await send("GET", "/students/lookup?cpf=123")).status).toBe(400);
  });

  it("ligar, trocar o financeiro e desligar seguem as regras (motivo, limite, menor nunca sem responsável)", async () => {
    await login("ana@exemplo.com");
    const base = `/students/${MINOR}/guardians`;
    expect((await send("POST", base, guardian())).status).toBe(400);
    expect((await send("POST", base, guardian({ reason: "ab" }))).status).toBe(400);
    expect((await send("POST", base, guardian({ cpf: "98765432100" , reason: "GUARDIAN_ADDED" }))).status).toBe(409);
    const linked = await send("POST", base, guardian({ reason: "GUARDIAN_ADDED" }));
    expect(linked.status).toBe(200);
    expect((await send("POST", base, guardian({ name: "Terceiro", cpf: "39053344705", email: "t@alfa.test", reason: "GUARDIAN_ADDED" }))).status).toBe(409);
    const second = (await linked.json()).guardians.find((g: { name: string }) => g.name === "Resp Dois").guardianId;
    expect((await send("PUT", `${base}/${second}`, { financial: false })).status).toBe(400);
    const swapped = await (await send("PUT", `${base}/${second}`, { financial: true })).json();
    expect(swapped.guardians[0].guardianId).toBe(second);
    expect((await send("POST", `${base}/${second}/unlink`, { reason: "x" })).status).toBe(400);
    const left = await (await send("POST", `${base}/${second}/unlink`, { reason: "GUARDIAN_REMOVED" })).json();
    expect(left.guardians).toMatchObject([{ guardianId: GUARDIAN, financial: true }]);
    const refused = await send("POST", `${base}/${GUARDIAN}/unlink`, { reason: "GUARDIAN_REMOVED" });
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("MINOR_NEEDS_GUARDIAN");
  });

  it("reenvia o convite até 3 vezes por dia (429 no quarto)", async () => {
    await login("ana@exemplo.com");
    const path = `/students/${MINOR}/guardians/${GUARDIAN}/invite`;
    for (let i = 0; i < 3; i++) expect((await send("POST", path)).status).toBe(204);
    expect((await send("POST", path)).status).toBe(429);
    expect((await send("POST", `/students/${MINOR}/guardians/00000000-0000-0000-0000-0000000009ff/invite`)).status).toBe(404);
  });

  it("portal: cartões só com id, nome, foto e self; gestão recebe 403", async () => {
    expect((await send("GET", "/portal/students")).status).toBe(401);
    await login("ana@exemplo.com");
    expect((await send("GET", "/portal/students")).status).toBe(403);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000012");
    const cards = await (await send("GET", "/portal/students")).json();
    expect(cards).toHaveLength(2);
    expect(cards[0]).toMatchObject({ id: ADULT, self: true });
    for (const c of cards) expect(Object.keys(c).sort()).toEqual([...openapi.components.schemas.PortalStudentCard.required].sort());
  });
});

describe("lista de alunos x OpenAPI (RF-ALU-01, CA11)", () => {
  it("o contrato declara a rota e o esquema StudentRow", () => {
    expect(Object.keys(openapi.paths["/students"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(openapi.components.schemas.StudentRow.required).toEqual(
      expect.arrayContaining(["id", "name", "photoUrl", "birthDate", "age", "minor", "ageRange", "registeredUnit", "createdAt", "seals"]),
    );
  });

  it("sem sessão 401; Professor 403; parâmetros inválidos 400; faixa inexistente 404", async () => {
    expect((await send("GET", "/students")).status).toBe(401);
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect((await send("GET", "/students")).status).toBe(403);
    await login("ana@exemplo.com");
    for (const bad of ["?size=10", "?page=0", "?sort=age", "?ageRangeId=x"]) expect((await send("GET", `/students${bad}`)).status).toBe(400);
    expect((await send("GET", "/students?ageRangeId=00000000-0000-0000-0000-0000000009ff")).status).toBe(404);
  });

  it("RNF-51: vários valores por filtro (OU), período, ordem padrão pela criação e contrato em lista", async () => {
    for (const name of ["ageRangeId", "modalityId", "classId"]) {
      expect(openapi.paths["/students"].get.parameters.find((p: { name: string }) => p.name === name)).toMatchObject({ style: "form", explode: false, schema: { type: "array", maxItems: 50 } });
    }
    await login("ana@exemplo.com");
    const names = async (qs: string) => ((await (await send("GET", `/students${qs}`)).json()).items as { name: string }[]).map((s) => s.name);
    expect(await names("")).toEqual(["Aluno Menor Fictício", "Aluno Adulto Fictício"]);
    expect(await names("?sort=name,desc")).toEqual(["Aluno Menor Fictício", "Aluno Adulto Fictício"]);
    const ids = ((await (await send("GET", "/students")).json()) as { items: { ageRange: { id: string } }[] }).items.map((s) => s.ageRange.id);
    expect(await names(`?ageRangeId=${ids.join(",")}`)).toHaveLength(2);
    expect(await names("?from=2026-01-10&to=2026-01-10")).toHaveLength(2);
    expect(await names("?from=2026-02-01")).toEqual([]);
    expect((await send("GET", "/students?from=2026-02-01&to=2026-01-01")).status).toBe(400);
    expect((await send("GET", "/students?from=2025-01-01&to=2026-12-31")).status).toBe(400);
    expect((await send("GET", `/students?classId=${Array.from({ length: 51 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`).join(",")}`)).status).toBe(400);
  });

  it("lista no formato do servidor, ordenada por nome, sem dado pessoal, e filtra por nome e faixa", async () => {
    await login("ana@exemplo.com");
    const all = await (await send("GET", "/students?sort=name")).json();
    expect(all).toMatchObject({ page: 1, size: 25, total: 2 });
    expect(all.items.map((s: { name: string }) => s.name)).toEqual(["Aluno Adulto Fictício", "Aluno Menor Fictício"]);
    for (const row of all.items) {
      expect(Object.keys(row).sort()).toEqual([...openapi.components.schemas.StudentRow.required].sort());
      expect(Object.keys(row.registeredUnit).sort()).toEqual(["id", "name"]);
    }
    expect(all.items[0]).toMatchObject({ minor: false, ageRange: { name: "Adulto" } });
    expect(all.items[1]).toMatchObject({ minor: true, ageRange: { name: "Infantil" } });
    const names = async (qs: string) => (await (await send("GET", `/students${qs}`)).json()).items.map((s: { name: string }) => s.name);
    expect(await names("?q=MENOR")).toEqual(["Aluno Menor Fictício"]);
    expect(await names("?q=adulto")).toEqual(["Aluno Adulto Fictício"]);
    const ranges = await (await send("GET", "/age-ranges")).json();
    const adulto = ranges.items.find((r: { name: string }) => r.name === "Adulto").id;
    expect(await names(`?ageRangeId=${adulto}`)).toEqual(["Aluno Adulto Fictício"]);
  });

  it("#1180: a busca acha por CPF, e-mail e telefone, com ou sem pontuação, como o servidor", async () => {
    await login("ana@exemplo.com");
    expect((await send("POST", "/students", adultBody({ email: "Novo1@alfa.test" }))).status).toBe(201);
    const names = async (q: string) => ((await (await send("GET", `/students?q=${encodeURIComponent(q)}`)).json()).items as { name: string }[]).map((s) => s.name);
    for (const q of ["111.444.777-35", "111.444", "NOVO1@alfa", "(21) 91234-5678", "91234", "+55 21 91234-5678"]) expect(await names(q), q).toEqual(["Novo Aluno"]);
    for (const q of ["444.777", "21", "%111"]) expect(await names(q), q).toEqual([]);
  });

  it("selos (RF-ALU-02): adulto sem e-mail é incompleto, menor com financeiro completo não tem selo, aniversariante de hoje, filtro e 400", async () => {
    await login("ana@exemplo.com");
    const rows = async (qs = "") => (await (await send("GET", `/students${qs || "?sort=name"}`)).json()).items as { name: string; seals: string[] }[];
    expect(openapi.paths["/students"].get.parameters.some((p: { name: string }) => p.name === "seal")).toBe(true);
    expect(openapi.components.schemas.StudentSeal.enum).toEqual(["INCOMPLETE_REGISTRATION", "EMAIL_PROBLEM", "BIRTHDAY_TODAY", "NEW", "SCHOLARSHIP", "TERM_PENDING"]);
    expect((await rows()).map((r) => r.seals)).toEqual([["INCOMPLETE_REGISTRATION"], []]);
    expect((await rows("?seal=INCOMPLETE_REGISTRATION")).map((r) => r.name)).toEqual(["Aluno Adulto Fictício"]);
    expect(await rows("?seal=EMAIL_PROBLEM")).toEqual([]);
    expect((await send("GET", "/students?seal=BOLSISTA")).status).toBe(400);
    const now = new Date();
    const today = `1990-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    await send("POST", "/students", adultBody({ cpf: "11144477735", email: "novo@alfa.test", name: "Aniversariante Hoje", birthDate: today }));
    expect((await rows("?seal=BIRTHDAY_TODAY")).map((r) => [r.name, r.seals])).toEqual([["Aniversariante Hoje", ["BIRTHDAY_TODAY"]]]);
  });

  it("Administrador vê a unidade de cadastro dele", async () => {
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await (await send("GET", "/students")).json()).total).toBe(2);
  });
});

const BJJ = "00000000-0000-0000-0000-000000000103";
const BJJ_CLASS = "00000000-0000-0000-0000-000000000601";
const JUDO_CLASS = "00000000-0000-0000-0000-000000000602";
const BJJ_PLAN = "00000000-0000-0000-0000-000000000602";
const UNKNOWN = "00000000-0000-0000-0000-00000000ffff";
const enrollAdult = () =>
  send("POST", `/students/${ADULT}/modalities`, { modalities: [{ unitId: CENTRO, modalityId: BJJ, primaryClassId: BJJ_CLASS, planId: BJJ_PLAN, dueDay: 5 }] });

describe("lista de alunos com matrícula x OpenAPI (RF-ALU-01, RF-ALU-02, R18 a R22)", () => {
  it("o contrato declara os filtros, as modalidades da linha, as contagens, o selo Novo e a lista simples", () => {
    const names = openapi.paths["/students"].get.parameters.map((p: { name: string }) => p.name);
    expect(names).toEqual(expect.arrayContaining(["modalityId", "classId", "levelId", "status"]));
    expect(openapi.components.schemas.StudentRow.required).toEqual(expect.arrayContaining(["status", "modalities"]));
    expect(openapi.components.schemas.StudentList.allOf[1].required).toContain("counts");
    expect(Object.keys(openapi.paths["/students/simple"].get.responses)).toEqual(expect.arrayContaining(["200", "400", "401", "403", "404"]));
    expect(openapi.components.schemas.StudentSimple.required.sort()).toEqual(["belt", "beltColor", "beltSecondaryColor", "blocked", "degree", "id", "name", "paused", "photoUrl"]);
  });

  it("a linha traz status e modalidades ativas, o selo Novo e as contagens; filtros por modalidade, turma, nível e situação combinam", async () => {
    await login("ana@exemplo.com");
    const before = await (await send("GET", "/students")).json();
    expect(before.counts).toEqual({ active: 0, former: 0, overdue: 0, blocked: 0 });
    expect(before.items.map((i: { status: string }) => i.status)).toEqual(["NONE", "NONE"]);
    expect((await enrollAdult()).status).toBe(201);
    const list = await (await send("GET", "/students")).json();
    const adult = list.items.find((i: { id: string }) => i.id === ADULT);
    expect(adult).toMatchObject({ status: "ACTIVE", seals: expect.arrayContaining(["NEW"]), modalities: [{ unit: { id: CENTRO }, modality: { id: BJJ }, primaryClass: { id: BJJ_CLASS }, level: { name: "Azul", degree: 2 } }] });
    expect(Object.keys(adult.modalities[0]).sort()).toEqual([...openapi.components.schemas.StudentRowModality.required].sort());
    expect(list.counts).toEqual({ active: 1, former: 0, overdue: 0, blocked: 0 });
    const ids = async (qs: string) => ((await (await send("GET", `/students?${qs}`)).json()).items as { id: string }[]).map((i) => i.id);
    expect(await ids("status=ACTIVE")).toEqual([ADULT]);
    expect(await ids("status=FORMER")).toEqual([]);
    expect(await ids(`modalityId=${BJJ}`)).toEqual([ADULT]);
    expect(await ids(`classId=${BJJ_CLASS}`)).toEqual([ADULT]);
    expect(await ids(`classId=${JUDO_CLASS}`)).toEqual([]);
    expect(await ids(`modalityId=${BJJ}&classId=${JUDO_CLASS}`)).toEqual([]);
    expect(await ids("seal=NEW")).toEqual([ADULT]);
    expect(await ids(`levelId=${UNKNOWN}`)).toEqual([]);
    // #1180: o nível é a faixa atual (Azul), na mesma linha da modalidade e da turma, e a faixa antiga não conta.
    const blue = adult.modalities[0].level.id as string;
    expect(await ids(`levelId=${blue}`)).toEqual([ADULT]);
    expect(await ids(`modalityId=${BJJ}&levelId=${blue}`)).toEqual([ADULT]);
    expect(await ids(`classId=${JUDO_CLASS}&levelId=${blue}`)).toEqual([]);
    expect(await ids("levelId=00000000-0000-0000-0000-000000000b01")).toEqual([]);
    // As contagens ignoram o filtro rápido e os demais filtros.
    expect((await (await send("GET", "/students?status=FORMER")).json()).counts).toEqual({ active: 1, former: 0, overdue: 0, blocked: 0 });
    expect((await send("GET", `/students?classId=${UNKNOWN}`)).status).toBe(404);
    expect((await send("GET", "/students?status=OUTRO")).status).toBe(400);
  });

  it("lista simples: gestão e Professor da turma veem só id, nome, foto, faixa e blocked; turma de outro 404; sem sessão 401; ambos os parâmetros 400", async () => {
    expect((await send("GET", `/students/simple?classId=${BJJ_CLASS}`)).status).toBe(401);
    await login("ana@exemplo.com");
    await enrollAdult();
    const mine = await (await send("GET", `/students/simple?classId=${BJJ_CLASS}`)).json();
    expect(mine).toEqual([{ id: ADULT, name: "Aluno Adulto Fictício", photoUrl: null, belt: "Branca", beltColor: "#FFFFFF", beltSecondaryColor: null, degree: 0, blocked: false, paused: false }]);
    expect((await send("GET", "/students/simple")).status).toBe(400);
    expect((await send("GET", `/students/simple?classId=${BJJ_CLASS}&lessonId=${BJJ_CLASS}-2026-01-05-19:00`)).status).toBe(400);
    expect(await (await send("GET", `/students/simple?lessonId=${BJJ_CLASS}-2026-01-05-19:00`)).json()).toEqual(mine);
    expect((await send("GET", `/students/simple?classId=${UNKNOWN}`)).status).toBe(404);
    // Professor (Ana é titular da turma 601, João da 602): o da turma dele vê, o da outra não.
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000013");
    expect(await (await send("GET", `/students/simple?classId=${BJJ_CLASS}`)).json()).toEqual(mine);
    expect((await send("GET", `/students/simple?classId=${JUDO_CLASS}`)).status).toBe(404);
    // Administrador: a turma da academia; turma de fora dela, 404.
    await login("varios@exemplo.com", "00000000-0000-0000-0000-000000000011");
    expect((await send("GET", `/students/simple?classId=${BJJ_CLASS}`)).status).toBe(200);
    expect((await send("GET", `/students/simple?classId=00000000-0000-0000-0000-0000000009ff`)).status).toBe(404);
  });
});

describe("cadastro rápido no mock (RF-MAT-06, CA17)", () => {
  const quick = (rows: unknown[], dryRun = false, confirmedCharges = { count: 0, totalCents: 0 }) => send("POST", "/students/quick-registration", { unitId: CENTRO, dryRun, rows, confirmedCharges });
  const adult = { name: "Lia Grade", birthDate: "1990-05-10" };
  const minor = { name: "Teo Grade", birthDate: "2018-03-02", guardianName: "Rui Grade", guardianPhone: "(92) 99123-4567" };

  it("conferir não grava e aponta o erro por linha; salvar é tudo ou nada", async () => {
    await login("ana@exemplo.com");
    const rows = [adult, { name: "X", birthDate: "2018-03-02" }];
    const check = await (await quick(rows, true)).json();
    expect(check.rows[0].errors).toEqual([]);
    expect(check.rows[1].errors.map((e: { field: string }) => e.field)).toEqual(["name", "guardianName", "guardianPhone"]);
    const refused = await quick(rows);
    expect(refused.status).toBe(422);
    expect((await refused.json()).fields[0].field).toBe("rows[1].name");
    expect((await (await quick([adult], true)).json()).rows[0].duplicate).toBeUndefined();
  });

  it("salva com selo de cadastro incompleto, sem endereço, com responsável provisório; duplicidade pede confirmação", async () => {
    await login("ana@exemplo.com");
    const res = await quick([adult, minor]);
    expect(res.status).toBe(201);
    const { created, students } = await res.json();
    expect(created).toBe(2);
    const record = await (await send("GET", `/students/${students[1].id}/record`)).json();
    expect(record.address.street).toBeNull();
    expect(record.seals).toContain("INCOMPLETE_REGISTRATION");
    expect(record.pendingGuardian).toEqual({ name: "Rui Grade", phone: "92991234567" });
    expect((await quick([adult])).status).toBe(409);
    expect((await quick([{ ...adult, confirmDuplicate: true }])).status).toBe(201);
  });

  it("RN-MAT-26: quem já treina entra sem cobrança agora; sem o total confirmado nada é gravado", async () => {
    await login("ana@exemplo.com");
    const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    const enrolling = { modalityId: "00000000-0000-0000-0000-000000000103", classId: BJJ_CLASS, planId: "00000000-0000-0000-0000-000000000602" };
    const row = { ...adult, name: "Caio Grade", ...enrolling, alreadyTraining: true, nextDueOn: due };
    const check = await (await quick([row, { ...adult, name: "Dani Grade", ...enrolling, alreadyTraining: true }, { ...adult, name: "Eva Grade", nextDueOn: due }], true)).json();
    expect(check.rows[0].forecast.count).toBe(1);
    expect(check.rows[0].forecast.charges[0].bornOn).not.toBeNull();
    expect(check.rows[1].errors).toEqual([{ field: "nextDueOn", message: "informe o próximo vencimento" }]);
    expect(check.rows[2].errors[0].field).toBe("alreadyTraining");
    const refused = await quick([row]);
    expect(refused.status).toBe(409);
    expect((await refused.json()).code).toBe("CHARGES_NOT_CONFIRMED");
    expect((await (await quick([row], true)).json()).rows[0].duplicate).toBeUndefined();
    const { totalCents } = check.rows[0].forecast;
    expect((await quick([row], false, { count: 1, totalCents })).status).toBe(201);
  });

  it("issue 1292: cadastra sem endereço com os campos nulos; endereço parcial é 400 no primeiro que falta", async () => {
    await login("ana@exemplo.com");
    const keys = ["postalCode", "street", "number", "complement", "district", "city", "state"];
    const noAddress = Object.fromEntries(Object.entries(adultBody()).filter(([k]) => !keys.includes(k)));
    const partial = await send("POST", "/students", { ...noAddress, postalCode: "01001000" });
    expect(partial.status).toBe(400);
    expect((await partial.json()).fields[0].field).toBe("street");
    const created = await send("POST", "/students", { ...noAddress, street: " ", complement: "" });
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject(Object.fromEntries(keys.map((k) => [k, null])));
  });
});
