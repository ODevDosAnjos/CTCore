import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { check, openFilters, options, rowAction } from "@/test/filters";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { AnnouncementItem } from "./types";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const item = (over: Partial<AnnouncementItem> = {}): AnnouncementItem => ({
  id: "a1",
  date: "2026-10-20T13:00:00Z",
  target: { kind: "CLASS", id: "k1", name: "Jiu-Jitsu Adulto" },
  title: "Aula de sexta cancelada",
  type: "CANCELED_CLASS",
  author: "Ana",
  status: "SENT",
  recipients: 12,
  reads: 5,
  pinnedUntil: null,
  estimatedRecipients: null,
  editable: false,
  ...over,
});
const two = [
  item(),
  item({ id: "a2", date: "2026-11-02T12:00:00Z", target: { kind: "ORGANIZATION", id: null, name: null }, title: "Recesso de Fim de Ano", type: "GENERAL", status: "SCHEDULED", recipients: null, reads: 0, editable: true }),
];

let calls: URLSearchParams[];
let deletes: string[];

const TIJUCA = { id: "u1", name: "Tijuca", shortName: "Tij" };
let used = 0;

function setup(list?: (p: URLSearchParams) => Response | Promise<Response>, path = "/operacao/comunicados", remove?: () => Response, withUnit = false) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls = [];
  deletes = [];
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session("COORDINATOR"))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/units/current", () => (withUnit ? HttpResponse.json({ id: TIJUCA.id, name: TIJUCA.name, coverUrl: null, paymentAccount: null }) : new HttpResponse(null, { status: 404 }))),
    http.get("/api/v1/announcements/daily-limit", () => HttpResponse.json({ used, limit: 20 })),
    http.get("/api/v1/age-ranges", () => HttpResponse.json({ canManage: false, items: [] })),
    http.get("/api/v1/modalities", () => HttpResponse.json([{ id: "m1", name: "Jiu-Jitsu", active: true }])),
    http.get("/api/v1/announcements/authors", () => HttpResponse.json({ items: [{ id: "p1", name: "Ana" }, { id: "p2", name: "Vera" }] })),
    http.get("/api/v1/classes", () => HttpResponse.json({ items: [{ id: "k1", name: "Jiu-Jitsu Adulto" }], page: 1, size: 100, total: 1 })),
    http.get("/api/v1/announcements", ({ request }) => {
      const p = new URL(request.url).searchParams;
      calls.push(p);
      return list ? list(p) : HttpResponse.json({ items: two, page: 1, size: 25, total: 2 });
    }),
    http.delete("/api/v1/announcements/:id", ({ params }) => {
      deletes.push(params.id as string);
      return remove ? remove() : new HttpResponse(null, { status: 204 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = () => screen.findByRole("heading", { name: /^Comunicados$/i, level: 1 });
const tableRow = (name: string) => screen.getAllByText(name).map((e) => e.closest("tr")).find(Boolean)!;
const failure = (status: number, code: string) => HttpResponse.json({ code, message: "m", fields: [], traceId: "t" }, { status });

afterEach(() => {
  used = 0;
  setDeviceNarrow(false);
});

describe("AnnouncementsPage (RF-COM-01)", () => {
  it("CA11: mostra data, destino, título, tipo, autor, situação, destinatários e lidos; no agendado, traços; pede data decrescente", async () => {
    setup();
    await ready();
    await screen.findAllByText("Aula de sexta cancelada");
    const sent = tableRow("Aula de sexta cancelada");
    expect(screen.getByRole("columnheader", { name: /^Horário$/i })).toBeInTheDocument();
    expect(within(sent).getByText("20/10")).toBeInTheDocument();
    expect(within(sent).getByText("10h00")).toBeInTheDocument();
    expect(within(sent).getByText("Turma · Jiu-Jitsu Adulto")).toBeInTheDocument();
    expect(within(sent).getByText("Aula Cancelada")).toBeInTheDocument();
    expect(within(sent).getByText("Ana")).toBeInTheDocument();
    expect(within(sent).getByText("Enviado")).toBeInTheDocument();
    expect(within(sent).getByText("12")).toBeInTheDocument();
    expect(within(sent).getByText("5 (42%)")).toBeInTheDocument();
    const scheduled = tableRow("Recesso de Fim de Ano");
    expect(within(scheduled).getByText(/^academia inteira$/i)).toBeInTheDocument();
    expect(within(scheduled).getByText(/^Agendado$/i)).toBeInTheDocument();
    expect(within(scheduled).getByText("02/11")).toBeInTheDocument();
    expect(within(scheduled).getByText("09h00")).toBeInTheDocument();
    expect(within(scheduled).queryByText(/agendado \d/i)).not.toBeInTheDocument();
    expect(within(scheduled).getAllByText("—")).toHaveLength(2);
    expect(calls.at(-1)!.get("sort")).toBe("date,desc");
    expect(screen.getAllByRole("link", { name: /^Novo comunicado$/i })[0]).toHaveAttribute("href", "/operacao/comunicados/novo");
  });

  it("CA15 (issue 657): o aviso automático do feriado, sem autor, mostra Sistema na coluna e no cartão do agendado", async () => {
    const auto = item({ id: "a3", title: "Feriado: Tiradentes", type: "NO_CLASS_DAY", author: null, target: { kind: "CLASSES", id: null, name: "Jiu-Jitsu Adulto" }, status: "SCHEDULED", recipients: null, reads: 0 });
    setup(() => HttpResponse.json({ items: [auto], page: 1, size: 25, total: 1 }));
    await ready();
    await screen.findAllByText("Feriado: Tiradentes");
    expect(within(tableRow("Feriado: Tiradentes")).getByText("Sistema")).toBeInTheDocument();
    cleanup();
    setDeviceNarrow(true);
    setup(() => HttpResponse.json({ items: [auto], page: 1, size: 25, total: 1 }));
    await ready();
    expect((await screen.findAllByText(/Sistema/)).length).toBeGreaterThan(0);
  });

  it("Issue 658 CA3 e 1112 CA3: o agendado tem o menu \"⋯\" com Editar e Cancelar; o enviado não tem menu", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Aula de sexta cancelada");
    const sent = tableRow("Aula de sexta cancelada");
    expect(within(sent).queryByRole("button", { name: /^Ações do comunicado/ })).toBeNull();
    expect(within(sent).queryByRole("button", { name: /Cancelar/ })).toBeNull();
    const scheduled = tableRow("Recesso de Fim de Ano");
    await user.click(within(scheduled).getByRole("button", { name: /^Ações do comunicado Recesso de fim de ano$/i }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Editar", "Cancelar"]);
    await user.click(screen.getByRole("menuitem", { name: "Editar" }));
    expect(currentLocation().pathname).toBe("/operacao/comunicados/a2/editar");
  });

  it("1112 CA3: agendado que o servidor não deixa editar (dia sem aula) só tem Cancelar", async () => {
    const user = userEvent.setup();
    setup(() => HttpResponse.json({ items: [{ ...two[1], editable: false }], page: 1, size: 25, total: 1 }));
    await ready();
    await screen.findAllByText("Recesso de Fim de Ano");
    await user.click(within(tableRow("Recesso de Fim de Ano")).getByRole("button", { name: /^Ações do comunicado/ }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Cancelar"]);
  });

  it("CA1: o menu mostra Comunicados ativo e a barra, a trilha Operação › Comunicados", async () => {
    setup();
    await ready();
    expect(within(screen.getByRole("navigation", { name: /^Menu Principal$/i, hidden: true })).getByRole("link", { name: /^Comunicados$/i, hidden: true })).toHaveAttribute("aria-current", "page");
    const trilha = screen.getByRole("navigation", { name: /^Você Está em$/i });
    expect(within(trilha).getByText("Operação")).toBeInTheDocument();
    expect(within(trilha).getByText("Comunicados")).toHaveAttribute("aria-current", "page");
  });

  it("CA1, CA3: cabeçalho só com o título, sem subtítulo nem nota do rodapé, sem busca e sem data nativa solta; Fixado até", async () => {
    setup(() => HttpResponse.json({ items: [item({ pinnedUntil: "2026-10-17" }), two[1]], page: 1, size: 25, total: 2 }), "/operacao/comunicados", undefined, true);
    await ready();
    await screen.findByRole("heading", { name: /^Comunicados$/i });
    expect(screen.queryByText(/o aluno lê no portal/)).toBeNull();
    expect(screen.queryByText(/limite de 20 por dia/)).toBeNull();
    expect(screen.queryByText(/Unidade Tijuca/)).toBeNull();
    await screen.findAllByText("Aula de sexta cancelada");
    expect(within(tableRow("Aula de sexta cancelada")).getByText("Fixado até 17/10")).toBeInTheDocument();
    expect(screen.queryByText(/Enviado não é editado nem apagado/)).toBeNull();
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(document.querySelector('input[type="date"]')).toBeNull();
    expect(screen.getByRole("button", { name: /^Filtros/ })).toBeInTheDocument();
    expect(calls.at(-1)!.get("from")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(calls.at(-1)!.get("to")).toBeNull();
  });

  it("CA8: com 20 de 20 a faixa amarela aparece e o botão fica desabilitado; com 3, 15 e 19 o subtítulo só aparece quando faltam 5 ou menos", async () => {
    used = 20;
    const { unmount } = setup(undefined, "/operacao/comunicados", undefined, true);
    await ready();
    expect(await screen.findByText(/^Limite de 20 comunicados hoje/)).toBeInTheDocument();
    const button = screen.getByRole("button", { name: /Novo comunicado/i });
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByRole("link", { name: /^Novo comunicado$/i })).toBeNull();
    unmount();
    used = 3;
    const second = setup(undefined, "/operacao/comunicados", undefined, true);
    await ready();
    await screen.findAllByText("Aula de sexta cancelada");
    expect(screen.queryByText(/enviados hoje/)).toBeNull();
    expect(screen.queryByText(/chegou a 20/)).toBeNull();
    second.unmount();
    used = 15;
    const third = setup(undefined, "/operacao/comunicados", undefined, true);
    await ready();
    expect(await screen.findByText("15 de 20 enviados hoje")).toBeInTheDocument();
    third.unmount();
    used = 19;
    setup(undefined, "/operacao/comunicados", undefined, true);
    await ready();
    expect(await screen.findByText("19 de 20 enviados hoje")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Novo comunicado$/i })[0]).toBeInTheDocument();
  });

  it("CA8: cancelar um agendado de hoje volta o botão e some a faixa", async () => {
    const user = userEvent.setup();
    used = 20;
    setup(
      undefined,
      "/operacao/comunicados",
      () => {
        used = 19;
        return new HttpResponse(null, { status: 204 });
      },
      true,
    );
    await ready();
    await screen.findByText(/^Limite de 20 comunicados hoje/);
    await screen.findAllByText(/^Recesso de fim de ano$/i);
    await openCancel(user, tableRow("Recesso de Fim de Ano"));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Cancelar comunicado$/i }));
    await waitFor(() => expect(screen.queryByText(/chegou a 20/)).toBeNull());
    expect(await screen.findByText("19 de 20 enviados hoje")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Novo comunicado$/i })[0]).toBeInTheDocument();
  });

  it("CA11: os filtros de período, turma e tipo vão para o endereço e para a consulta", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Aula de sexta cancelada");
    const dialog = await openFilters(user);
    await check(user, dialog, "Tipo", "Aviso Geral");
    await waitFor(() => expect(calls.at(-1)!.get("type")).toBe("GENERAL"));
    await waitFor(() => expect(options(dialog, "Turma")).toContain("Jiu-Jitsu Adulto"));
    await check(user, dialog, "Turma", "Jiu-Jitsu Adulto");
    await waitFor(() => expect(calls.at(-1)!.get("classId")).toBe("k1"));
    await user.click(within(dialog).getByRole("button", { name: /^Escolher datas$/i }));
    await user.type(screen.getByLabelText("Início"), "2026-10-01");
    await user.type(screen.getByLabelText("Fim"), "2026-10-31");
    await waitFor(() => expect(calls.at(-1)!.get("from")).toBe("2026-10-01"));
    await waitFor(() => expect(calls.at(-1)!.get("to")).toBe("2026-10-31"));
    expect(currentLocation().search).toContain("type=GENERAL");
    expect(currentLocation().search).toContain("classId=k1");
  });

  it("Issue 658 CA4: Filtros com Período (atalhos), Autor, Modalidade, Turma e Tipo, sem Unidade; dois autores e uma modalidade vão ao endereço e à consulta", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Aula de sexta cancelada");
    const dialog = await openFilters(user);
    for (const label of ["Hoje", "Ontem", "7 Dias", "15 Dias", "30 Dias", "Escolher Datas"]) expect(within(dialog).getByRole("button", { name: label })).toBeInTheDocument();
    for (const group of ["Autor", "Modalidade", "Turma", "Tipo"]) expect(within(dialog).getByRole("group", { name: group })).toBeInTheDocument();
    expect(within(dialog).queryByRole("group", { name: "Academia" })).toBeNull();
    expect(options(dialog, "Tipo")).toEqual(["Aula Cancelada", "Evento", "Troca de Professor", "Alteração de Horário", "Recesso", "Aviso Geral", "Outro"]);
    await waitFor(() => expect(options(dialog, "Autor")).toEqual(["Ana", "Vera"]));
    await check(user, dialog, "Autor", "Ana");
    await check(user, dialog, "Autor", "Vera");
    await waitFor(() => expect(options(dialog, "Modalidade")).toContain("Jiu-Jitsu"));
    await check(user, dialog, "Modalidade", "Jiu-Jitsu");
    await waitFor(() => expect(calls.at(-1)!.get("modalityId")).toBe("m1"));
    expect(calls.at(-1)!.get("authorId")).toBe("p1,p2");
    expect(decodeURIComponent(currentLocation().search)).toContain("authorId=p1,p2");
    expect(currentLocation().search).toContain("modalityId=m1");
  });

  it("Issue 658 CA1, CA9: com 16 de 20 o cabeçalho mostra a contagem; o endereço antigo ?novo=organizacao mostra só a lista", async () => {
    used = 16;
    setup(undefined, "/operacao/comunicados?novo=organizacao", undefined, true);
    await ready();
    expect(await screen.findByText("16 de 20 enviados hoje")).toBeInTheDocument();
    await screen.findAllByText("Aula de sexta cancelada");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("CA11: confirmar o cancelamento chama o DELETE e recarrega a lista", async () => {
    const user = userEvent.setup();
    setup();
    await ready();
    await screen.findAllByText("Recesso de Fim de Ano");
    const before = calls.length;
    await openCancel(user, tableRow("Recesso de Fim de Ano"));
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Comunicado Agendado$/i });
    expect(within(dialog).getByText("O comunicado agendado é apagado e não será enviado. A vaga do limite diário volta.")).toBeInTheDocument();
    expect(within(dialog).getByText("Resumo")).toBeInTheDocument();
    expect(within(dialog).getByText(/“Recesso de fim de ano” · agendado para 02\/11 às 09h00/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/^academia inteira$/i)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar comunicado$/i }));
    await waitFor(() => expect(deletes).toEqual(["a2"]));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("CA11: o 409 mostra o erro e a linha continua; manter fecha sem chamar o servidor", async () => {
    const user = userEvent.setup();
    setup(undefined, "/operacao/comunicados", () => failure(409, "ANNOUNCEMENT_ALREADY_SENT"));
    await ready();
    await screen.findAllByText("Recesso de Fim de Ano");
    const before = calls.length;
    await openCancel(user, tableRow("Recesso de Fim de Ano"));
    const dialog = await screen.findByRole("dialog", { name: /^Cancelar Comunicado Agendado$/i });
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar comunicado$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("já foi enviado");
    expect(calls.length).toBe(before);
    expect(screen.getAllByText("Recesso de Fim de Ano").length).toBeGreaterThan(0);
    await user.click(within(dialog).getByRole("button", { name: /^Voltar$/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deletes).toEqual(["a2"]);
  });

  it("CA11: 404 no cancelamento (já apagado) fecha a janela e recarrega; 403 e outros erros ficam na janela", async () => {
    const user = userEvent.setup();
    let status = 404;
    setup(undefined, "/operacao/comunicados", () => failure(status, status === 403 ? "FORBIDDEN" : "NOT_FOUND"));
    await ready();
    await screen.findAllByText("Recesso de Fim de Ano");
    const open = () => openCancel(user, tableRow("Recesso de Fim de Ano"));
    const before = calls.length;
    await open();
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Cancelar comunicado$/i }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
    status = 403;
    await screen.findAllByText("Recesso de Fim de Ano");
    await open();
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar comunicado$/i }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Você não pode cancelar");
    status = 500;
    await user.click(within(dialog).getByRole("button", { name: /^Cancelar comunicado$/i }));
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent(/Recurso não encontrado/));
  });

  it("CA12: carregando, depois vazio sem filtro com o botão Novo comunicado", async () => {
    setup(() => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect(screen.getByText("Carregando…")).toBeInTheDocument();
    expect(await screen.findByText("Nenhum Comunicado Ainda")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^Novo comunicado$/i })).toHaveLength(2);
  });

  it("CA12: vazio com filtro mostra a diferença e Limpar filtros", async () => {
    const user = userEvent.setup();
    setup((p) => HttpResponse.json({ items: p.get("type") ? [] : two, page: 1, size: 25, total: p.get("type") ? 0 : 2 }), "/operacao/comunicados?type=GENERAL");
    expect(await screen.findByText("Nenhum Comunicado com Estes Filtros")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Limpar Filtros$/i }));
    await screen.findAllByText("Aula de sexta cancelada");
    expect(currentLocation().search).not.toContain("type=");
  });

  it("CA12: erro com tentar de novo e 403 do servidor mostra sem permissão", async () => {
    const user = userEvent.setup();
    let mode: "error" | "ok" = "error";
    const { unmount } = setup(() => (mode === "error" ? failure(500, "X") : HttpResponse.json({ items: two, page: 1, size: 25, total: 2 })));
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    mode = "ok";
    await user.click(retry);
    await screen.findAllByText("Aula de sexta cancelada");
    unmount();
    setup(() => failure(403, "FORBIDDEN"));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA17: no celular há botão largo com +, sem subtítulo, sem filtros e a janela abre pelo cartão", async () => {
    const user = userEvent.setup();
    used = 3;
    setDeviceNarrow(true);
    setup(undefined, "/operacao/comunicados", undefined, true);
    await ready();
    await screen.findByRole("heading", { name: /^Comunicados$/i });
    expect(screen.queryByText(/de 20 hoje/)).toBeNull();
    expect(screen.getByRole("link", { name: /^Novo comunicado$/i }).className).toContain("w-full");
    await screen.findAllByText("Recesso de Fim de Ano");
    const card = screen.getAllByRole("listitem").find((li) => li.className.includes("rounded-md border p-3") && li.textContent?.includes("Recesso"))!;
    await openCancel(user, card);
    expect(await screen.findByRole("dialog", { name: /^Cancelar Comunicado Agendado$/i })).toBeInTheDocument();
  });

  it("CA12: a 360 px as linhas viram cartões e o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(true);
      window.innerWidth = 360;
      const { container, unmount } = setup();
      await ready();
      await screen.findAllByText("Aula de sexta cancelada");
      const cards = screen.getAllByRole("listitem").filter((li) => li.className.includes("rounded-md border p-3"));
      expect(cards).toHaveLength(2);
      expect(within(cards[1]).getByRole("button", { name: /^Ações do comunicado Recesso de fim de ano$/i })).toBeInTheDocument();
      expect(within(cards[0]).getByText("Jiu-Jitsu Adulto · 20/10 · 5 de 12 leram")).toBeInTheDocument();
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});

// Issue 658 (D1): "Cancelar" fica no menu "⋯" da linha agendada.
async function openCancel(user: ReturnType<typeof userEvent.setup>, row: HTMLElement) {
  await rowAction(user, row, /^Ações do comunicado/, "Cancelar");
}

describe("Comunicados: aba Envios (RF-COM-04, issue 925)", () => {
  const email = (over: object = {}) => ({
    id: "e1", recipient: "ana@ctcore.test", subject: "Recesso de fim de ano", sentAt: "2026-10-20T13:05:00Z", status: "SENT", kind: "ANNOUNCEMENT", read: true, emailProblem: false, ...over,
  });
  const rows = [email(), email({ id: "e2", recipient: "carla@ctcore.test", subject: "Nova cobrança", status: "NOT_DELIVERED", kind: "AUTOMATIC", read: null, emailProblem: true })];
  let asked: URLSearchParams[];
  const open = (path: string, reply: () => Response = () => HttpResponse.json({ items: rows, page: 1, size: 25, total: rows.length })) => {
    asked = [];
    const view = setup(undefined, path);
    server.use(
      http.get("/api/v1/emails", ({ request }) => {
        asked.push(new URL(request.url).searchParams);
        return reply();
      }),
    );
    return view;
  };

  it("CA3, CA5: a aba fica em ?aba=envios e mostra destinatário, assunto, data, hora, situação, leitura e o selo Com problema", async () => {
    const user = userEvent.setup();
    open("/operacao/comunicados?type=GENERAL");
    await user.click(await screen.findByRole("tab", { name: /^Envios$/i }));
    expect((await screen.findAllByText("ana@ctcore.test")).length).toBeGreaterThan(0);
    expect(currentLocation().search).toContain("aba=envios");
    const sent = tableRow("ana@ctcore.test");
    for (const text of ["Recesso de fim de ano", "20/10/2026", "10h05", "Enviado", "Lido no portal"]) expect(within(sent).getByText(text)).toBeInTheDocument();
    const failed = tableRow("carla@ctcore.test");
    expect(within(failed).getByText("Não entregue")).toBeInTheDocument();
    expect(within(failed).getByText("Com problema")).toBeInTheDocument();
    expect(within(failed).getByText("—")).toBeInTheDocument();
    // O filtro da lista de comunicados não passa para os e-mails.
    expect(asked.at(-1)!.toString()).toBe("page=1&size=25");
  });

  it("CA4: busca e situação vão ao endereço com prefixo e à consulta; sem resultado, Limpar volta e continua na aba", async () => {
    const user = userEvent.setup();
    open("/operacao/comunicados?aba=envios&envios.q=zz&envios.status=NOT_DELIVERED", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect(await screen.findByText(/^Nenhum e-mail encontrado$/i)).toBeInTheDocument();
    expect(asked.at(-1)!.get("q")).toBe("zz");
    expect(asked.at(-1)!.get("status")).toBe("NOT_DELIVERED");
    await user.click(screen.getByRole("button", { name: /^Limpar Filtros$/i }));
    await waitFor(() => expect(currentLocation().search).toBe("?aba=envios"));
  });

  it("CA10: vazio, erro, sem permissão e axe a 360 px nos dois temas", async () => {
    const empty = open("/operacao/comunicados?aba=envios", () => HttpResponse.json({ items: [], page: 1, size: 25, total: 0 }));
    expect(await screen.findByText(/^Nenhum e-mail enviado$/i)).toBeInTheDocument();
    empty.unmount();
    const broken = open("/operacao/comunicados?aba=envios", () => failure(500, "X"));
    expect(await screen.findByRole("button", { name: /^Tentar de Novo$/i })).toBeInTheDocument();
    broken.unmount();
    const denied = open("/operacao/comunicados?aba=envios", () => failure(403, "FORBIDDEN"));
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    denied.unmount();
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(true);
      window.innerWidth = 360;
      const { container, unmount } = open("/operacao/comunicados?aba=envios");
      expect((await screen.findAllByText("Nova cobrança")).length).toBeGreaterThan(0);
      expect(await axeViolations(container)).toEqual([]);
      unmount();
    }
  });
});
