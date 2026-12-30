import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { UnitScopeProvider } from "@/features/units/UnitScopeProvider";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { gate } from "@/test/gate";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { OneOffChargeDialog, type MarkedStudents } from "./OneOffChargeDialog";

const onDone = vi.fn();
const onClose = vi.fn();
const DUE = "2099-01-10";
const session = { account: { id: "a", email: "x@x.com", name: "Carla Mendes" }, links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }], activeLinkId: "l1", twoFactor: { enabled: false, required: false } };
const people = [{ id: "s1", name: "Maria Lima" }, { id: "s2", name: "Mariana Costa" }];
const klass = (id: string, name: string) => ({ id, name, activeStudents: 2, capacity: 20 });
const detail = (students = people) => ({ id: "k1", unit: { id: "u1", name: "Centro" }, students });
const json = (body: object, status = 200) => () => HttpResponse.json(body, { status });
const fail = (status: number, code: string, fields: { field: string; message: string }[] = []) => json({ code, message: "m", traceId: "t", fields }, status);

let sent: Record<string, unknown>[];
let asked: string[];

type Handler = () => Response | Promise<Response>;

function setup(opts: { post?: Handler; classes?: Handler; roster?: Handler; marked?: MarkedStudents; topUnit?: string } = {}) {
  sent = [];
  asked = [];
  onDone.mockClear();
  onClose.mockClear();
  if (opts.topUnit) localStorage.setItem("ctcore.unitScope.l1", opts.topUnit);
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: true, units: [{ id: "u1", name: "Centro", coverUrl: null }, { id: "u2", name: "Norte", coverUrl: null }] })),
    http.get("/api/v1/classes", ({ request }) => {
      asked.push(new URL(request.url).search);
      return opts.classes ? opts.classes() : HttpResponse.json({ items: [klass("k1", "Turma Noite"), klass("k2", "Turma Manhã")], page: 1, size: 100, total: 2 });
    }),
    http.get("/api/v1/classes/:id", () => (opts.roster ? opts.roster() : HttpResponse.json(detail()))),
    http.post("/api/v1/charges/one-off", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return opts.post ? opts.post() : HttpResponse.json({ created: 1, totalCents: 12000 }, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <ToastProvider>
        <SessionProvider>
          <UnitScopeProvider>
            <OneOffChargeDialog onClose={onClose} onDone={onDone} marked={opts.marked} />
          </UnitScopeProvider>
        </SessionProvider>
      </ToastProvider>
    </ThemeProvider>,
  );
}

type User = ReturnType<typeof userEvent.setup>;
const create = () => screen.getByRole("button", { name: "Criar cobranças" });
const fill = async (user: User) => {
  await user.type(screen.getByLabelText(/Descrição/), "Exame de faixa");
  await user.type(screen.getByLabelText(/Valor/), "12000");
  fireEvent.change(screen.getByLabelText(/Vencimento/), { target: { value: DUE } });
};
const toClass = (user: User) => user.click(screen.getByRole("radio", { name: "Uma turma" }));
const pickClass = async (user: User, id = "k1") => user.selectOptions(await screen.findByRole("combobox", { name: /Turma/ }), id);

describe("Nova cobrança avulsa em grupo (issue 1279)", () => {
  it("turma: pede a unidade em Todas, mostra a lista marcada com contagem e total, e envia só quem ficou marcado", async () => {
    const user = userEvent.setup();
    setup();
    await toClass(user);
    expect(screen.getByText("0 cobranças · R$ 0,00")).toBeInTheDocument();
    expect(screen.getByText("Alunos bloqueados não entram. Para cobrá-los, marque em Alunos.")).toBeInTheDocument();
    expect(create()).toBeDisabled();
    expect(asked).toEqual([]);
    await screen.findByRole("option", { name: "Centro" });
    await user.selectOptions(screen.getByRole("combobox", { name: /Unidade/ }), "u1");
    await pickClass(user);
    expect(asked).toEqual(["?unitId=u1&status=ACTIVE&size=100"]);
    expect(await screen.findByRole("checkbox", { name: "Maria Lima" })).toBeChecked();
    await fill(user);
    expect(screen.getByText("2 cobranças · R$ 240,00")).toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Mariana Costa" }));
    expect(screen.getByText("1 cobrança · R$ 120,00")).toBeInTheDocument();
    await user.click(create());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId("toast-live")).toHaveTextContent("1 cobrança criada.");
    expect(onClose).toHaveBeenCalled();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ unitId: "u1", classId: "k1", studentIds: ["s1"], description: "Exame de faixa", amountCents: 12000, dueOn: DUE });
    expect(sent[0].requestId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("com a unidade do topo não pede outra; desmarcar tudo não envia; trocar de turma marca todos de novo", async () => {
    const user = userEvent.setup();
    setup({ topUnit: "u1" });
    await toClass(user);
    await pickClass(user);
    expect(screen.queryByRole("combobox", { name: /Unidade/ })).not.toBeInTheDocument();
    await fill(user);
    await user.click(await screen.findByRole("checkbox", { name: "Maria Lima" }));
    await user.click(screen.getByRole("checkbox", { name: "Mariana Costa" }));
    expect(create()).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: "Mariana Costa" }));
    expect(create()).toBeEnabled();
    await pickClass(user, "k2");
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "Maria Lima" })).toBeChecked());
  });

  it("a recusa diz os nomes, relê a turma e o reenvio usa o mesmo requestId", async () => {
    const user = userEvent.setup();
    let refused = false;
    setup({
      topUnit: "u1",
      roster: () => HttpResponse.json(detail(refused ? [people[0]] : people)),
      post: () => {
        if (refused) return HttpResponse.json({ created: 1, totalCents: 12000 }, { status: 201 });
        refused = true;
        return fail(409, "CONFLICT", [{ field: "studentIds[1]", message: "Mariana Costa: não está mais nesta turma" }])();
      },
    });
    await toClass(user);
    await pickClass(user);
    await screen.findByRole("checkbox", { name: "Mariana Costa" });
    await fill(user);
    await user.click(create());
    expect(await screen.findByText("Mariana Costa: não está mais nesta turma")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("checkbox", { name: "Mariana Costa" })).not.toBeInTheDocument());
    expect(onClose).not.toHaveBeenCalled();
    await user.click(create());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent.map((b) => b.studentIds)).toEqual([["s1", "s2"], ["s1"]]);
    expect(sent[1].requestId).toBe(sent[0].requestId);
  });

  it("recusa sem campos fica em texto e não relê a turma; duplo clique envia uma vez", async () => {
    const user = userEvent.setup();
    const hold = gate();
    let reads = 0;
    setup({ topUnit: "u1", roster: () => (reads++, HttpResponse.json(detail())), post: async () => (await hold.opened, fail(404, "NOT_FOUND")()) });
    await toClass(user);
    await pickClass(user);
    await screen.findByRole("checkbox", { name: "Maria Lima" });
    await fill(user);
    await user.click(create());
    await user.click(create());
    hold.release();
    expect(await screen.findByRole("alert")).toHaveTextContent("Algum aluno, turma ou unidade está fora do seu alcance. Nada foi salvo.");
    expect(sent).toHaveLength(1);
    expect(reads).toBe(1);
  });

  it("mais de 200 na turma: avisa e só cria depois de desmarcar até caber", async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 201 }, (_, i) => ({ id: `s${i}`, name: `Aluno ${i}` }));
    setup({ topUnit: "u1", roster: json(detail(many)) });
    await toClass(user);
    await pickClass(user);
    expect(await screen.findByText("201 alunos marcados. Desmarque até ficar com 200 ou menos.")).toBeInTheDocument();
    await fill(user);
    expect(create()).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Aluno 0" }));
    expect(screen.queryByText(/Desmarque até ficar/)).not.toBeInTheDocument();
    expect(create()).toBeEnabled();
  });

  it("turma sem aluno mostra o vazio, sem criar; voltar para Um aluno traz a busca", async () => {
    const user = userEvent.setup();
    setup({ topUnit: "u1", roster: json(detail([])) });
    await toClass(user);
    await pickClass(user);
    expect(await screen.findByText("Esta turma não tem alunos ativos.")).toBeInTheDocument();
    await fill(user);
    expect(create()).toBeDisabled();
    await user.click(screen.getByRole("radio", { name: "Um aluno" }));
    expect(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)")).toBeInTheDocument();
  });

  it("unidade sem turma ativa diz o vazio", async () => {
    const user = userEvent.setup();
    setup({ topUnit: "u1", classes: json({ items: [], page: 1, size: 100, total: 0 }) });
    await toClass(user);
    expect(await screen.findByText("Nenhuma turma ativa nesta unidade.")).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Turma/ })).not.toBeInTheDocument();
  });

  it("lista de turmas: carregando, erro com nova tentativa e sem permissão", async () => {
    const user = userEvent.setup();
    const hold = gate();
    setup({ topUnit: "u1", classes: async () => (await hold.opened, fail(500, "INTERNAL_ERROR")()) });
    await toClass(user);
    expect(await screen.findByText("Carregando…")).toBeInTheDocument();
    hold.release();
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    server.use(http.get("/api/v1/classes", fail(403, "FORBIDDEN")));
    await user.click(retry);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("alunos da turma: erro com nova tentativa", async () => {
    const user = userEvent.setup();
    let broken = true;
    setup({ topUnit: "u1", roster: () => (broken ? fail(500, "INTERNAL_ERROR")() : HttpResponse.json(detail())) });
    await toClass(user);
    await pickClass(user);
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    broken = false;
    await user.click(retry);
    expect(await screen.findByRole("checkbox", { name: "Maria Lima" })).toBeChecked();
  });

  it("marcados de duas unidades em comum: pede a unidade e envia sem turma", async () => {
    const user = userEvent.setup();
    setup({ marked: { people, units: [{ id: "u1", name: "Centro" }, { id: "u2", name: "Norte" }] } });
    expect(screen.queryByRole("radiogroup", { name: "Para quem" })).not.toBeInTheDocument();
    await fill(user);
    expect(create()).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Unidade"), "u2");
    await user.click(create());
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent[0]).toMatchObject({ unitId: "u2", studentIds: ["s1", "s2"] });
    expect(sent[0]).not.toHaveProperty("classId");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px, com a lista da turma, não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup({ topUnit: "u1" });
    await toClass(user);
    await pickClass(user);
    await within(await screen.findByRole("group", { name: "Alunos" })).findByRole("checkbox", { name: "Maria Lima" });
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
