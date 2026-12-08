import { pickReason } from "@/test/reason";
import { render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { choiceRoutes, enrollmentOf, modalityRow } from "./enrollmentFixtures";
import { RecordEnrollment } from "./RecordEnrollment";
import type { Enrollment } from "./types";

type Result = Parameters<typeof RecordEnrollment>[0]["enrollment"];
const reload = vi.fn();
const result = (status: Result["status"], data?: Enrollment): Result => ({ status, data, reload });
const show = (enrollment: Result, canGrant = false, path = "/") =>
  render(
    <ThemeProvider>
      <SessionProvider>
        <MemoryRouter initialEntries={[path]}>
          <ToastProvider><RecordEnrollment studentId="s1" studentName="Aluno Teste" canGrant={canGrant} enrollment={enrollment} onChanged={() => {}} /></ToastProvider>
        </MemoryRouter>
      </SessionProvider>
    </ThemeProvider>,
  );

describe("aba Matrícula e modalidades (R23, R27, CA33)", () => {
  beforeEach(() => reload.mockClear());

  it("carregando, sem permissão e erro com nova tentativa", async () => {
    const user = userEvent.setup();
    const first = show(result("loading"));
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    first.unmount();
    const second = show(result("forbidden"));
    expect(screen.getByText("Você Não Tem Acesso")).toBeInTheDocument();
    second.unmount();
    show(result("error"));
    await user.click(screen.getByRole("button", { name: /^Tentar de Novo$/i }));
    expect(reload).toHaveBeenCalled();
  });

  it("RF-BEN-02: Conceder benefício só aparece com permissão de benefícios e abre a janela da modalidade", async () => {
    const user = userEvent.setup();
    const data = enrollmentOf([modalityRow(), modalityRow({ id: "m2", canEdit: false })]);
    const without = show(result("ready", data));
    expect(screen.queryByRole("button", { name: /^Conceder Benefício$/i })).toBeNull();
    without.unmount();
    show(result("ready", data), true);
    expect(screen.getAllByRole("button", { name: /^Conceder Benefício$/i })).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^Conceder Benefício$/i }));
    expect(await screen.findByRole("dialog", { name: /^Conceder benefício em Jiu-Jitsu$/i })).toBeInTheDocument();
  });

  it("CA1: encerrar a modalidade mostra o aviso de sucesso", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students/s1/modalities/m1/end-preview", () => HttpResponse.json({ openCharges: [] })),
      http.post("/api/v1/students/s1/modalities/m1/end", () => HttpResponse.json(enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-02-01T12:00:00Z" })]))),
    );
    show(result("ready", enrollmentOf([modalityRow()])));
    await user.click(screen.getByRole("button", { name: /^Encerrar$/i }));
    await screen.findByRole("dialog", { name: /^Encerrar Jiu-Jitsu$/i });
    await pickReason(user, screen, "FINANCIAL", undefined, /^Motivo$/);
    await user.click(screen.getByRole("button", { name: /^Encerrar Modalidade$/i }));
    expect(await screen.findByText("Modalidade encerrada.")).toBeInTheDocument();
    expect(reload).toHaveBeenCalled();
  });

  it("sem matrícula mostra o estado vazio explicativo", () => {
    show(result("ready", { id: null, status: "NONE", enrolledAt: null, reopenedAt: null, modalities: [] }));
    expect(screen.getByText("Sem Matrícula")).toBeInTheDocument();
    expect(screen.getByText(/nova matrícula/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Nova Matrícula$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
  });

  it("modalidade encerrada aparece sem ações", () => {
    show(result("ready", enrollmentOf([modalityRow({ status: "ENDED", endedAt: "2026-03-01T12:00:00Z" })])));
    expect(screen.getByText("Encerrada")).toBeInTheDocument();
    expect(within(screen.getAllByRole("listitem")[0]).queryByRole("button")).toBeNull();
    // R11: ex-aluno recomeça pelo assistente, já no aluno
    expect(screen.getByRole("link", { name: /^Adicionar Modalidade$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
  });

  it("RF-MAT-03: Encerrar só aparece na modalidade que a pessoa pode alterar, habilitado, e abre a janela", async () => {
    const user = userEvent.setup();
    show(result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m2", canEdit: false })])));
    expect(screen.getAllByRole("button", { name: /^Encerrar$/i })).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Encerrar$/i })).toBeEnabled();
    expect(screen.queryByText(/em breve/)).toBeNull();
    await user.click(screen.getByRole("button", { name: /^Encerrar$/i }));
    expect(await screen.findByRole("dialog", { name: /^Encerrar Jiu-Jitsu$/i })).toBeInTheDocument();
  });

  it("CA1, CA3: linha de limite, Adicionar modalidade, grade, ordem dos botões e Encerrar em contorno vermelho", () => {
    show(result("ready", enrollmentOf([modalityRow(), modalityRow({ id: "m2" }), modalityRow({ id: "m3" })])), true);
    expect(screen.getByText("Uma matrícula na organização · até 10 modalidades ativas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Adicionar Modalidade$/i })).toHaveAttribute("href", "/alunos/nova-matricula?aluno=s1");
    const card = screen.getAllByRole("listitem")[0];
    for (const l of ["Unidade", "Turma Principal", "Outros Horários", "Plano", "Vencimento"]) expect(within(card).getByText(l)).toBeInTheDocument();
    expect(within(card).getAllByRole("button").map((b) => b.textContent)).toEqual(["Trocar Turma", "Trocar Plano", "Conceder Benefício", "Transferir", "Encerrar"]);
    expect(within(card).getByRole("button", { name: /^Encerrar$/i }).className).toMatch(/danger/);
  });

  it("CA1: com 10 modalidades ativas o botão fica desabilitado", () => {
    show(result("ready", enrollmentOf(Array.from({ length: 10 }, (_, i) => modalityRow({ id: "m" + i })))));
    expect(screen.queryByRole("link", { name: /^Adicionar Modalidade$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Adicionar Modalidade$/i })).toBeDisabled();
  });

  it("CA2: quem só lê não vê Adicionar modalidade nem botões de troca", () => {
    show(result("ready", enrollmentOf([modalityRow({ canEdit: false })])));
    expect(screen.queryByText("Adicionar Modalidade")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Trocar Turma$/i })).toBeNull();
  });

  it("CA5 (#787): sem a seção Situação do aluno nem botão desabilitado", () => {
    show(result("ready", enrollmentOf([modalityRow()])));
    expect(screen.queryByText("Situação do Aluno")).toBeNull();
    for (const n of ["Inativar", "Reativar", "Cancelar cobranças acumuladas"]) expect(screen.queryByRole("button", { name: n })).toBeNull();
  });

  it("RN-MAT-18: a modalidade com pedido de encerramento aberto traz o selo Encerramento solicitado e segue ativa", () => {
    show(result("ready", enrollmentOf([modalityRow({ closureRequestedAt: "2026-10-20T15:00:00Z" }), modalityRow({ id: "m2" })])));
    expect(screen.getAllByText("Encerramento Solicitado")).toHaveLength(1);
    expect(screen.getAllByText("Ativa")).toHaveLength(2);
  });

  it("CA10 (#661): a ficha com ?pedido= abre normal, sem janela de troca nem chamada ao pedido", async () => {
    let asked = false;
    server.use(...choiceRoutes(), http.get("/api/v1/portal-requests/r1", () => ((asked = true), HttpResponse.json({}))));
    show(result("ready", enrollmentOf([modalityRow()])), false, "/alunos/s1?pedido=r1");
    await screen.findByText("Jiu-Jitsu");
    await Promise.resolve();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(asked).toBe(false);
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = show(result("ready", enrollmentOf([modalityRow({ nextPlan: { id: "p2", name: "Plano Trimestral" } }), modalityRow({ id: "m2", canEdit: false })])));
    expect(await axeViolations(container)).toEqual([]);
  });
});
