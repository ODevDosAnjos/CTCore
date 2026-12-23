import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";

// RF-INI-03: GET /home/teacher do MSW na forma do contrato.
const openapi = parse(readFileSync(join(process.cwd(), "../docs/openapi.yaml"), "utf8"));
const json = { "Content-Type": "application/json" };
const required = (name: string): string[] => [...openapi.components.schemas[name].required].sort();
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: json, body: body === undefined ? undefined : JSON.stringify(body) });
const login = async (email: string, linkId?: string) => {
  await send("POST", "/auth/login", { email, password: "segredo123" });
  if (linkId) await send("PUT", "/auth/session/link", { linkId });
};
const STUDENT_LINK = "00000000-0000-0000-0000-000000000012";

describe("Início do Professor x OpenAPI (RF-INI-03)", () => {
  it("o contrato declara a rota e as respostas", () => {
    const op = openapi.paths["/home/teacher"].get;
    expect(Object.keys(op.responses)).toEqual(expect.arrayContaining(["200", "401", "403"]));
  });

  it("sem sessão 401", async () => {
    expect((await send("GET", "/home/teacher")).status).toBe(401);
  });

  it("Professor: próxima aula e semana nos campos do contrato, com a substituição sem atalho", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-23T12:00:00")); // segunda-feira com aula de Jiu-Jitsu Adulto à noite
    await login("prof@exemplo.com");
    const response = await send("GET", "/home/teacher");
    vi.useRealTimers();
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(Object.keys(view).sort()).toEqual(required("TeacherHome"));
    expect(Object.keys(view.next).sort()).toEqual(required("TeacherHomeLesson"));
    for (const s of view.next.students) expect(Object.keys(s).sort()).toEqual(required("TeacherHomeStudent"));
    expect(view.next.students.slice(0, 5).some((s: { belt: string | null }) => s.belt === null)).toBe(true);
    expect(view.week.length).toBeGreaterThan(0);
    for (const l of view.week) {
      expect(Object.keys(l).sort()).toEqual(required("TeacherHomeWeekLesson"));
      expect(l.id).not.toBe(view.next.id);
      expect(l.date >= "2026-11-23" && l.date <= "2026-11-29").toBe(true);
    }
    const sub = [view.next, ...view.week].find((l: { substitute: boolean }) => l.substitute);
    expect(sub).toMatchObject({ date: "2026-11-24", canOpen: false });
    expect(sub.replaces.name).toBeTruthy();
  });

  it("substituição de amanhã como próxima aula: só a contagem, sem alunos (RN-PRO-06)", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-23T23:30:00")); // depois da última aula de segunda
    await login("prof@exemplo.com");
    const { next } = await (await send("GET", "/home/teacher")).json();
    vi.useRealTimers();
    expect(next).toMatchObject({ date: "2026-11-24", substitute: true, canOpen: false, students: [] });
    expect(next.activeStudents).toBeGreaterThan(0);
  });

  it("Coordenador, Administrador e portal 403", async () => {
    for (const email of ["ana@exemplo.com", "admin@exemplo.com"]) {
      await login(email);
      expect((await send("GET", "/home/teacher")).status).toBe(403);
    }
    await login("varios@exemplo.com", STUDENT_LINK);
    expect((await send("GET", "/home/teacher")).status).toBe(403);
  });
});
