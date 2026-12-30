import { pickReason } from "@/test/reason";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ChangeClassDialog } from "./ChangeClassDialog";
import { choiceRoutes, enrollmentOf, modalityRow } from "./enrollmentFixtures";

let bodies: unknown[];
const onDone = vi.fn();
const onClose = vi.fn();

const dialog = () => (
  <ThemeProvider>
    <ChangeClassDialog studentId="s1" row={modalityRow()} onClose={onClose} onDone={onDone} />
  </ThemeProvider>
);

function setup(put?: () => Response, ...routes: Parameters<typeof server.use>) {
  bodies = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    ...choiceRoutes(),
    http.put("/api/v1/students/s1/modalities/m1/class", async ({ request }) => {
      bodies.push(await request.json());
      return put ? put() : HttpResponse.json(enrollmentOf([modalityRow()]));
    }),
  );
  if (routes.length) server.use(...routes);
  return render(dialog());
}

describe("janela Trocar turma (R9, R25, CA34, CA5 da #468)", () => {
  it("o motivo curto (menos de 3 caracteres) mantém o botão desabilitado; sem motivo não envia reason", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    const submit = screen.getByRole("button", { name: "Trocar turma" });
    await waitFor(() => expect(submit).toBeEnabled());
    await pickReason(user, screen, "OTHER", "ab");
    expect(submit).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Motivo (Opcional)"), "");
    await user.click(submit);
    await waitFor(() => expect(bodies).toEqual([{ primaryClassId: "k3", otherClassIds: ["k2"] }]));
  });

  it("avisa que vale na hora, envia a turma e os outros horários e fecha com atualização", async () => {
    const user = userEvent.setup();
    setup();
    expect(await screen.findByText("A troca vale agora: o aluno aparece na nova turma a partir da próxima aula.")).toBeInTheDocument();
    expect(screen.getByText("Plano e mensalidade não mudam.")).toBeInTheDocument();
    expect(screen.getByText("Turma Principal Atual").nextElementSibling).toHaveTextContent("Turma Manhã");
    const submit = screen.getByRole("button", { name: "Trocar turma" });
    expect(submit).toBeDisabled();
    expect(screen.getByRole("option", { name: "Turma Tarde · 18 alunos" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /Turma Manhã/ })).toBeNull();
    expect(screen.getByText("O aluno pode treinar também nesses horários")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Nova Turma Principal"), "k3");
    await user.click(screen.getByRole("checkbox", { name: "Turma Manhã" }));
    await user.click(screen.getByRole("checkbox", { name: "Turma Noite" }));
    await pickReason(user, screen, "OTHER", "Mudou o horário de trabalho");
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([{ primaryClassId: "k3", otherClassIds: ["k1"], reason: "OTHER", reasonText: "Mudou o horário de trabalho" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("R18: com a turma pedida pelo aluno a janela abre com ela escolhida", async () => {
    render(
      <ThemeProvider>
        <ChangeClassDialog studentId="s1" row={modalityRow()} initial="k3" onClose={onClose} onDone={onDone} />
      </ThemeProvider>,
    );
    server.use(...choiceRoutes());
    expect(await screen.findByLabelText("Nova Turma Principal")).toHaveValue("k3");
  });

  it("mostra o 422 do servidor no campo e não fecha", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "UNPROCESSABLE", fields: [{ field: "primaryClassId", message: "turma inativa" }] }, { status: 422 }));
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    await waitFor(() => expect(screen.getByRole("button", { name: "Trocar turma" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Trocar turma" }));
    expect(await screen.findByText("Turma inativa.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("403 do servidor aparece no alto, sem fechar", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    await waitFor(() => expect(screen.getByRole("button", { name: "Trocar turma" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Trocar turma" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Você não tem permissão para alterar esta modalidade.");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("falha ao carregar as turmas pede nova tentativa; 403 mostra o estado sem permissão", async () => {
    server.use(http.get("/api/v1/classes", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const first = render(dialog());
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    first.unmount();
    server.use(http.get("/api/v1/classes", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    render(dialog());
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  const ACCEPT = "Confirmo a entrada fora da faixa etária";
  const ranged = () =>
    http.get("/api/v1/classes", () =>
      HttpResponse.json({
        items: [
          { id: "k1", name: "Turma Manhã", ageRange: { name: "Infantil", minAge: 4, maxAge: 12 } },
          { id: "k2", name: "Turma Noite" },
          { id: "k3", name: "Turma Tarde", ageRange: { name: "Juvenil", minAge: 13, maxAge: 17 } },
        ],
        page: 0,
        size: 100,
        total: 3,
      }),
    );
  const ageIs = (studentAge: number) => http.get("/api/v1/students/s1/enrollment/class-warnings", () => HttpResponse.json({ studentAge, ageRange: null, ageOutOfRange: false }));

  it("#1281: turma fora da faixa etária avisa, segura o botão até a marca e envia o que foi visto; a turma que o aluno já tem não pede", async () => {
    const user = userEvent.setup();
    setup(undefined, ranged(), ageIs(30));
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    expect(await screen.findByText("Fora da faixa etária da turma: 30 anos, faixa 13 a 17")).toBeInTheDocument();
    // Turma Manhã (infantil) é a principal atual: fica marcada como outro horário sem pedir confirmação
    await user.click(screen.getByRole("checkbox", { name: "Turma Manhã" }));
    const submit = screen.getByRole("button", { name: "Trocar turma" });
    expect(submit).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: ACCEPT }));
    expect(submit).toBeEnabled();
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([{ primaryClassId: "k3", otherClassIds: ["k2", "k1"], ageConfirmations: [{ classId: "k3", studentAge: 30, minAge: 13, maxAge: 17 }] }]);
  });

  it("#1281: recusa do servidor por faixa etária recarrega a idade e a marca cai quando o que se vê mudou", async () => {
    const user = userEvent.setup();
    let age = 30;
    setup(
      () => HttpResponse.json({ code: "AGE_RANGE_NOT_CONFIRMED", message: "x", fields: [{ field: "primaryClassId", message: "Fora da faixa etária da turma: 31 anos, faixa 13 a 17" }] }, { status: 409 }),
      ranged(),
      http.get("/api/v1/students/s1/enrollment/class-warnings", () => HttpResponse.json({ studentAge: age, ageRange: null, ageOutOfRange: true })),
    );
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    await user.click(await screen.findByRole("checkbox", { name: ACCEPT }));
    age = 31;
    await user.click(screen.getByRole("button", { name: "Trocar turma" }));
    await waitFor(() => expect(screen.getByRole("checkbox", { name: ACCEPT })).not.toBeChecked());
    expect(screen.getByRole("button", { name: "Trocar turma" })).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("#1281: falha ao conferir a idade mostra o erro com nova tentativa; sem permissão mostra o estado próprio; nos dois o botão espera", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/students/s1/enrollment/class-warnings", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await user.selectOptions(await screen.findByLabelText("Nova Turma Principal"), "k3");
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    expect(screen.getByRole("button", { name: "Trocar turma" })).toBeDisabled();
    server.use(ageIs(30));
    await user.click(retry);
    await waitFor(() => expect(screen.getByRole("button", { name: "Trocar turma" })).toBeEnabled());
    expect(bodies).toEqual([]);
    server.use(http.get("/api/v1/students/s1/enrollment/class-warnings", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    await user.selectOptions(screen.getByLabelText("Nova Turma Principal"), "k2");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar turma" })).toBeDisabled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await screen.findByLabelText("Nova Turma Principal");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
