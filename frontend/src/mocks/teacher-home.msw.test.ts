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

  it("Professor: aulas e alunos nos campos do contrato, com a substituição de amanhã sem atalho", async () => {
    await login("prof@exemplo.com");
    const response = await send("GET", "/home/teacher");
    expect(response.status).toBe(200);
    const view = await response.json();
    expect(Object.keys(view).sort()).toEqual(required("TeacherHome"));
    expect(view.lessons.length).toBeGreaterThan(0);
    for (const l of view.lessons) {
      expect(Object.keys(l).sort()).toEqual(required("TeacherHomeLesson"));
      expect(["TODAY", "TOMORROW"]).toContain(l.day);
      for (const s of l.students) expect(Object.keys(s).sort()).toEqual(required("TeacherHomeStudent"));
    }
    const sub = view.lessons.find((l: { substitute: boolean }) => l.substitute);
    expect(sub).toMatchObject({ day: "TOMORROW", canOpen: false });
    expect(sub.replaces.name).toBeTruthy();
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
