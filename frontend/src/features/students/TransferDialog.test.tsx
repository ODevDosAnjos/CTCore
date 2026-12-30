import { pickReason } from "@/test/reason";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "./enrollmentFixtures";
import { TransferDialog } from "./TransferDialog";
import type { Enrollment } from "./types";

let bodies: unknown[];
let queries: string[];
const onDone = vi.fn();
const onClose = vi.fn();

const dialog = (enrollment: Enrollment) => (
  <ThemeProvider>
    <TransferDialog studentId="s1" row={enrollment.modalities[0]} onClose={onClose} onDone={onDone} />
  </ThemeProvider>
);

function setup(enrollment: Enrollment = enrollmentOf([modalityRow()]), post?: () => Response) {
  bodies = [];
  queries = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    ...choiceRoutes(queries),
    http.post("/api/v1/students/s1/modalities/m1/transfer", async ({ request }) => {
      bodies.push(await request.json());
      return post ? post() : HttpResponse.json(enrollment);
    }),
  );
  return render(dialog(enrollment));
}

async function fill(user: ReturnType<typeof userEvent.setup>) {
  await user.selectOptions(await screen.findByLabelText("Para"), "u2");
  await user.selectOptions(await screen.findByLabelText("Turma principal na Norte"), "k3");
  await user.selectOptions(await screen.findByLabelText("Plano na Norte"), "p2");
}

describe("janela Transferir para outra unidade (R11, R25, CA34)", () => {
  it("oferece só outras unidades, pede turmas e planos da unidade nova, mostra o dia de vencimento dela e não envia dia (#651 CA13)", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByLabelText("Para");
    expect(screen.getByRole("option", { name: "Norte" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Centro" })).toBeNull();
    await fill(user);
    expect(queries.filter((q) => q.includes("unitId=u2") && q.includes("modalityId=mod1"))).toHaveLength(2);
    const submit = screen.getByRole("button", { name: "Transferir" });
    expect(submit).toBeDisabled();
    expect(screen.getByRole("option", { name: "Turma Tarde · 18 alunos" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Plano Trimestral · R$ 220,00" })).toBeInTheDocument();
    expect(await screen.findByText("O vencimento passa a ser o dia 12, o dia de vencimento da Norte.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByLabelText(/Dia de Vencimento/)).toBeNull();
    expect(submit).toBeDisabled();
    expect(screen.getByText(/Mensalidade passa de R\$ 180,00 para R\$ 220,00 a partir de [a-z]{3}\/\d{4}\./)).toBeInTheDocument();
    expect(screen.getByText(/continua devida na Centro\./)).toBeInTheDocument();
    expect(screen.getByText("O administrador da Norte é avisado.")).toBeInTheDocument();
    await pickReason(user, screen, "OTHER", "Mudou de bairro");
    await waitFor(() => expect(submit).toBeEnabled());
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([{ unitId: "u2", primaryClassId: "k3", otherClassIds: [], planId: "p2", reason: "OTHER", reasonText: "Mudou de bairro" }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("avisa das cobranças e mostra o 422 do servidor no campo", async () => {
    const user = userEvent.setup();
    setup(enrollmentOf([modalityRow()]), () => HttpResponse.json({ code: "UNPROCESSABLE", fields: [{ field: "planId", message: "plano inativo" }] }, { status: 422 }));
    expect(await screen.findByText(/Cobranças já geradas ficam na unidade de origem/)).toBeInTheDocument();
    await fill(user);
    await pickReason(user, screen, "OTHER", "Mudou de bairro");
    await waitFor(() => expect(screen.getByRole("button", { name: "Transferir" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Transferir" }));
    expect(await screen.findByText("Plano inativo.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sem as configurações da unidade nova, a janela segue sem a linha do dia (o servidor usa o dia da unidade)", async () => {
    const user = userEvent.setup();
    setup();
    server.use(http.get("/api/v1/units/u2", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    await fill(user);
    expect(screen.queryByText(/O vencimento passa a ser/)).toBeNull();
    await pickReason(user, screen, "OTHER", "Mudou de bairro");
    await waitFor(() => expect(screen.getByRole("button", { name: "Transferir" })).toBeEnabled());
  });

  it("#1281: na unidade nova, turma fora da faixa etária pede a marca de cada uma e envia o que foi visto", async () => {
    const user = userEvent.setup();
    setup();
    server.use(
      http.get("/api/v1/classes", () =>
        HttpResponse.json({
          items: [
            { id: "k3", name: "Turma Tarde", ageRange: { name: "Juvenil", minAge: 13, maxAge: 17 } },
            { id: "k4", name: "Turma Sábado", ageRange: { name: "Infantil", minAge: 4, maxAge: 12 } },
          ],
          page: 0,
          size: 100,
          total: 2,
        }),
      ),
    );
    await fill(user);
    await user.click(screen.getByRole("checkbox", { name: "Turma Sábado" }));
    await pickReason(user, screen, "OTHER", "Mudou de bairro");
    expect(await screen.findByText("Turma Tarde: fora da faixa etária da turma: 30 anos, faixa 13 a 17")).toBeInTheDocument();
    expect(screen.getByText("Turma Sábado: fora da faixa etária da turma: 30 anos, faixa 4 a 12")).toBeInTheDocument();
    const submit = screen.getByRole("button", { name: "Transferir" });
    const [first, second] = screen.getAllByRole("checkbox", { name: "Confirmo a entrada fora da faixa etária" });
    await user.click(first);
    expect(submit).toBeDisabled();
    await user.click(second);
    await user.click(submit);
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(bodies).toEqual([
      {
        unitId: "u2", primaryClassId: "k3", otherClassIds: ["k4"], planId: "p2", reason: "OTHER", reasonText: "Mudou de bairro",
        ageConfirmations: [{ classId: "k3", studentAge: 30, minAge: 13, maxAge: 17 }, { classId: "k4", studentAge: 30, minAge: 4, maxAge: 12 }],
      },
    ]);
  });

  it("falha ao carregar as unidades pede nova tentativa; 403 mostra o estado sem permissão", async () => {
    server.use(http.get("/api/v1/units/reachable", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const first = render(dialog(enrollmentOf([modalityRow()])));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    first.unmount();
    server.use(http.get("/api/v1/units/reachable", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    render(dialog(enrollmentOf([modalityRow()])));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    await fill(user);
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
