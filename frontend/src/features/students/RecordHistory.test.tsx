import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { vi } from "vitest";
import { server } from "@/mocks/server";
import { RecordHistory } from "./RecordHistory";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const entry = (action: string, at: string, actor: string | null = "Carla Mendes", reason: string | null = null) => ({ action, at, actor, actorProfile: actor ? "ADMINISTRATOR" : null, reason: null, reasonText: reason });

function serve(items: unknown[] | Response) {
  server.use(http.get("/api/v1/students/:id/history", () => (items instanceof Response ? items : HttpResponse.json({ items, page: 1, size: 100, total: items.length }))));
  render(<RecordHistory id="s1" />);
}
async function pick(user: ReturnType<typeof userEvent.setup>, filter: string, option: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(filter) }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("ficha do aluno: aba Histórico (RF-ALU-03)", () => {
  it("120: mostra os textos da anonimização e do pedido de exclusão concluído", async () => {
    serve([entry("student.anonymized", ago(1)), entry("deletion_request.completed", ago(1), null)]);
    expect(await screen.findByText("Aluno Anonimizado")).toBeInTheDocument();
    expect(screen.getByText("Pedido de Exclusão Concluído")).toBeInTheDocument();
  });

  it("CA11: filtra por Área e por Período; Sistema sem ator; sem Ver na auditoria", async () => {
    const user = userEvent.setup();
    serve([
      entry("student.updated", ago(5), "Carla Mendes", "telefone novo"),
      entry("charge.reminder_sent", ago(10), null),
      entry("student.created", ago(500)),
    ]);
    expect(await screen.findByText("Dados Pessoais Alterados")).toBeInTheDocument();
    expect(screen.getByText("Carla Mendes · Administrador")).toBeInTheDocument();
    expect(screen.getByText("Sistema")).toBeInTheDocument();
    expect(screen.getByText("Motivo: telefone novo")).toBeInTheDocument();
    expect(screen.queryByText("Cadastro do Aluno")).toBeNull();
    expect(screen.queryByText("Ver na auditoria")).toBeNull();
    await pick(user, "Área", "Financeiro");
    expect(screen.queryByText("Dados Pessoais Alterados")).toBeNull();
    expect(screen.getByText("Alteração Registrada")).toBeInTheDocument();
    expect(screen.queryByText("charge.reminder_sent")).toBeNull();
    await pick(user, "Área", "Todas");
    await pick(user, "Período", "Todo o Período");
    expect(screen.getByText("Cadastro do Aluno")).toBeInTheDocument();
  });

  it("CA12: sem registros, filtro sem resultado, 403 e erro com Tentar de novo", async () => {
    const user = userEvent.setup();
    serve([entry("student.updated", ago(1))]);
    await screen.findByText("Dados Pessoais Alterados");
    await pick(user, "Área", "Financeiro");
    expect(screen.getByText("Nenhuma ação neste filtro.")).toBeInTheDocument();
  });

  it("CA12: lista vazia", async () => {
    serve([]);
    expect(await screen.findByText("Ainda não há ações registradas para este aluno.")).toBeInTheDocument();
  });

  it("CA12: 403 mostra sem permissão", async () => {
    serve(HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA12: erro mostra Tentar de novo", async () => {
    serve(HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }));
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("117 CA8: o download dos dados do aluno aparece em texto, sem o código", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
    try {
      serve([entry("student.data_downloaded", "2026-12-14T12:00:00Z")]);
      expect(await screen.findByText("Dados do Aluno Baixados")).toBeInTheDocument();
      expect(screen.queryByText("student.data_downloaded")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("pagina no front: 30 registros, 25 por página", async () => {
    const user = userEvent.setup();
    serve(Array.from({ length: 30 }, (_, i) => entry("student.updated", ago(1 + i * 0.01))));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(26);
    expect(screen.getByText("1–25 de 30")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Próxima Página" }));
    expect(within(table).getAllByRole("row")).toHaveLength(6);
  });
});
