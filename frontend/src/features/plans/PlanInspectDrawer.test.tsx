import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { ToastProvider } from "@/components/ui/toast";
import { axeViolations } from "@/test/axe";
import { PlanInspectDrawer } from "./PlanInspectDrawer";
import type { PlanDetail, PlanRow } from "./usePlans";

const plan: PlanRow = {
  id: "p5",
  unit: { id: "u1", name: "Tijuca" },
  modality: { id: "m1", name: "Jiu-Jitsu" },
  ageRange: null,
  name: "Adulto 2x (antigo)",
  valueCents: 15000,
  weeklyFrequency: 2,
  validOtherUnits: false,
  studentsUsing: 3,
  status: "INACTIVE",
};
const detail: PlanDetail = {
  ...plan,
  lastChange: null,
  deactivation: { at: "2026-08-01T15:00:00Z", by: "Carla Mendes" },
  valueHistory: [
    { startsOn: "2025-03-01", valueCents: 15000, changedBy: "Carla Mendes" },
    { startsOn: "2024-01-01", valueCents: 13000, changedBy: null },
  ],
};

function setup(opts: { get?: () => Response; activate?: () => Response; showOtherUnits?: boolean } = {}) {
  const activated: string[] = [];
  const onClose = vi.fn();
  const onDone = vi.fn();
  server.use(
    http.get("/api/v1/plans/p5", () => (opts.get ? opts.get() : HttpResponse.json(detail))),
    http.post("/api/v1/plans/p5/activate", () => {
      activated.push("p5");
      return opts.activate ? opts.activate() : HttpResponse.json({ ...plan, status: "ACTIVE" });
    }),
  );
  render(
    <ToastProvider>
      <PlanInspectDrawer id="p5" showOtherUnits={opts.showOtherUnits ?? true} onClose={onClose} onDone={onDone} />
    </ToastProvider>,
  );
  return { activated, onClose, onDone };
}

describe("PlanInspectDrawer (RN-PLA-06)", () => {
  it("CA11: chip, aviso de só consulta, alunos, quem desativou, Vale em outras unidades e o histórico do mais novo para o mais antigo; sem campo editável", async () => {
    setup();
    const d = within(await screen.findByRole("dialog", { name: "Adulto 2x (antigo)" }));
    expect(d.getByText("Desativado")).toBeInTheDocument();
    expect(d.getByText("Tijuca · R$ 150,00 · 2x por semana")).toBeInTheDocument();
    expect(d.getByText("Plano desativado: só consulta. Reative para editar ou voltar a oferecer.")).toBeInTheDocument();
    expect(await d.findByText("Desativado em 01/08/2026 por Carla Mendes")).toBeInTheDocument();
    expect(d.getByText("Alunos que Ainda Usam").nextSibling).toHaveTextContent("3");
    expect(d.getByText("Vale em Outras Unidades").nextSibling).toHaveTextContent("Não");
    const rows = d.getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("01/03/2025R$ 150,00Carla Mendes");
    expect(rows[1]).toHaveTextContent("01/01/2024R$ 130,00—");
    expect(d.queryByText(/não mudam: para outra/)).toBeNull();
    expect(d.queryByRole("textbox")).toBeNull();
  });

  it("CA11: sem a política Depende do plano a linha Vale em outras unidades não aparece", async () => {
    setup({ showOtherUnits: false });
    await screen.findByText("Desativado em 01/08/2026 por Carla Mendes");
    expect(screen.queryByText("Vale em Outras Unidades")).toBeNull();
  });

  it("CA12: Reativar plano chama a API, fecha e recarrega", async () => {
    const user = userEvent.setup();
    const { activated, onClose, onDone } = setup();
    await screen.findByText("Desativado em 01/08/2026 por Carla Mendes");
    await user.click(screen.getByRole("button", { name: "Reativar plano" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(activated).toEqual(["p5"]);
    expect(onClose).toHaveBeenCalled();
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Plano reativado.");
  });

  it("CA12: 409 mostra o conflito na gaveta e nada fecha", async () => {
    const user = userEvent.setup();
    const { onClose, onDone } = setup({ activate: () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }) });
    await screen.findByText("Desativado em 01/08/2026 por Carla Mendes");
    await user.click(screen.getByRole("button", { name: "Reativar plano" }));
    expect(await screen.findByText(/Já existe um plano ativo com esta modalidade, frequência e faixa etária/)).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("issue 1200 CA8: plano ativo mostra Ativo, os dados e o histórico, sem o aviso de consulta nem Reativar", async () => {
    setup({ get: () => HttpResponse.json({ ...detail, status: "ACTIVE", deactivation: null }) });
    const d = within(await screen.findByRole("dialog", { name: "Adulto 2x (antigo)" }));
    expect(d.getByText("Ativo")).toBeInTheDocument();
    expect(d.queryByText("Desativado")).toBeNull();
    expect(d.queryByText(/só consulta/)).toBeNull();
    expect(d.queryByRole("button", { name: "Reativar plano" })).toBeNull();
    expect(d.getByText("Histórico de Valor")).toBeInTheDocument();
  });

  it("issue 1200 CA8: enquanto carrega não há selo nem ação", async () => {
    setup({ get: () => new Promise<Response>(() => {}) as unknown as Response });
    const d = within(await screen.findByRole("dialog", { name: "Plano" }));
    expect(d.queryByText("Desativado")).toBeNull();
    expect(d.queryByText("Ativo")).toBeNull();
    expect(d.queryByRole("button", { name: "Reativar plano" })).toBeNull();
  });

  it("issue 1200 CA6: endereço que não é de um plano diz que ele não existe, sem Tentar de Novo", async () => {
    setup({ get: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "id", message: "valor inválido" }] }, { status: 400 }) });
    expect(await screen.findByText("Plano Não Encontrado")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de Novo" })).toBeNull();
  });

  it("CA15: erro com Tentar de novo; Reativar só aparece com o plano carregado", async () => {
    const user = userEvent.setup();
    let fail = true;
    setup({ get: () => (fail ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json(detail)) });
    const retry = await screen.findByRole("button", { name: "Tentar de Novo" });
    expect(screen.queryByRole("button", { name: "Reativar plano" })).toBeNull();
    fail = false;
    await user.click(retry);
    expect(await screen.findByText("Desativado em 01/08/2026 por Carla Mendes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reativar plano" })).toBeEnabled();
  });

  it("CA15: 403 mostra sem permissão", async () => {
    setup({ get: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA15: sem violações no axe", async () => {
    setup();
    await screen.findByText("Desativado em 01/08/2026 por Carla Mendes");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
