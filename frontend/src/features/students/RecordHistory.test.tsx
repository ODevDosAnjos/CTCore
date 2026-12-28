import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, vi } from "vitest";
import { server } from "@/mocks/server";
import { historyArea, RecordHistory } from "./RecordHistory";

const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const entry = (action: string, at: string, actor: string | null = "Carla Mendes", reason: string | null = null) => ({ action, at, actor, actorProfile: actor ? "ADMINISTRATOR" : null, reason: null, reasonText: reason });

// Simula o servidor: área, período e página vêm da consulta.
let asked: URLSearchParams[] = [];
function serve(items: ReturnType<typeof entry>[] | Response, url = "/") {
  asked = [];
  server.use(
    http.get("/api/v1/students/:id/history", ({ request }) => {
      if (items instanceof Response) return items;
      const p = new URL(request.url).searchParams;
      asked.push(p);
      const page = Number(p.get("page")), size = Number(p.get("size"));
      const found = items.filter((e) => (!p.get("area") || historyArea(e.action) === p.get("area")) && (p.get("period") === "all" || e.at >= ago(365)));
      return HttpResponse.json({ items: found.slice((page - 1) * size, page * size), page, size, total: found.length });
    }),
  );
  render(
    <MemoryRouter initialEntries={[url]}>
      <RecordHistory id="s1" />
    </MemoryRouter>,
  );
}
async function pick(user: ReturnType<typeof userEvent.setup>, filter: string, option: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(filter) }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("ficha do aluno: aba Histórico (RF-ALU-03)", () => {
  beforeEach(() => void vi.setSystemTime(new Date("2026-10-29T12:00:00-03:00")));
  afterEach(() => void vi.useRealTimers());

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
    await waitFor(() => expect(screen.queryByText("Dados Pessoais Alterados")).toBeNull());
    expect(await screen.findByText("Alteração Registrada")).toBeInTheDocument();
    expect(screen.queryByText("charge.reminder_sent")).toBeNull();
    await pick(user, "Área", "Todas");
    await pick(user, "Período", "Todo o Período");
    expect(await screen.findByText("Cadastro do Aluno")).toBeInTheDocument();
  });

  it("CA12: sem registros, filtro sem resultado, 403 e erro com Tentar de novo", async () => {
    const user = userEvent.setup();
    serve([entry("student.updated", ago(1))]);
    await screen.findByText("Dados Pessoais Alterados");
    await pick(user, "Área", "Financeiro");
    expect(await screen.findByText("Nenhuma ação neste filtro.")).toBeInTheDocument();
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

  it("issue 112 (CA11): 130 ações mostram 1–25 de 130, e a página e o tamanho vão ao servidor", async () => {
    const user = userEvent.setup();
    serve(Array.from({ length: 130 }, (_, i) => entry("student.updated", ago(1 + i * 0.01))));
    const table = await screen.findByRole("table");
    expect(within(table).getAllByRole("row")).toHaveLength(26);
    expect(screen.getByText("1–25 de 130")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Próxima Página" }));
    expect(await screen.findByText("26–50 de 130")).toBeInTheDocument();
    expect(asked.at(-1)!.get("page")).toBe("2");
  });

  it("issue 112 (CA11): o endereço traz de volta a página e os filtros", async () => {
    serve(Array.from({ length: 30 }, (_, i) => entry("student.updated", ago(400 + i))), "/?aba=historico&historico.periodo=all&historico.area=STUDENTS&historico.pagina=2");
    expect(await screen.findByText("26–30 de 30")).toBeInTheDocument();
    expect(Object.fromEntries(asked[0])).toEqual({ area: "STUDENTS", period: "all", page: "2", size: "25" });
  });

  it("issue 112: só ações de mais de 12 meses mostram o filtro sem resultado, não a ficha vazia", async () => {
    serve([entry("student.created", ago(500))]);
    expect(await screen.findByText("Nenhuma ação neste filtro.")).toBeInTheDocument();
  });
});
