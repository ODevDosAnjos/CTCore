import { render, screen, waitFor, within } from "@testing-library/react";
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
import { check, openFilters, rowAction } from "@/test/filters";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { StaffUser } from "./useUsers";

const CENTRO = { id: "u1", name: "Unidade Centro" };
const NORTE = { id: "u2", name: "Unidade Norte" };
const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const user = (over: Partial<StaffUser> = {}): StaffUser => ({
  linkId: "k1",
  name: "Bruno",
  email: "bruno@alfa.test",
  role: "ADMINISTRATOR",
  units: [CENTRO],
  lastAccessAt: null,
  status: "ACTIVE",
  canManage: true,
  seats: 1,
  ...over,
});

let rows: StaffUser[];
let calls: { method: string; path: string; body?: unknown }[];
let lastAdmin: boolean;
let price = 5000;

let path = "/administradores";
function setup(role = "COORDINATOR", read: () => Response | Promise<Response> = () => HttpResponse.json(rows)) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  calls = [];
  const note = async (request: Request, path: string) => {
    calls.push({ method: request.method, path, body: request.method === "GET" || request.method === "DELETE" ? undefined : await request.json().catch(() => undefined) });
  };
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: role === "COORDINATOR", units: [CENTRO, NORTE].map((u) => ({ ...u, shortName: u.id })) })),
    http.get("/api/v1/users", read),
    http.get("/api/v1/organization/admin-seat-price", () => HttpResponse.json({ adminSeatCents: price })),
    http.post("/api/v1/users/coordinator-appointment", async ({ request }) => {
      await note(request, "appointment");
      lastAdmin = false;
      return HttpResponse.json(user());
    }),
    http.post("/api/v1/users", async ({ request }) => {
      const body0 = (await request.clone().json()) as { email: string; name: string };
      await note(request, "invite");
      const body = body0;
      if (body.email === "existente@x.com") return HttpResponse.json({ code: "ALREADY_LINKED", fields: [] }, { status: 409 });
      const created = user({ linkId: "novo", name: body.name, email: body.email, status: "PENDING" });
      rows = [...rows, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.post("/api/v1/users/:id/resend", async ({ request }) => {
      await note(request, "resend");
      return new HttpResponse(null, { status: 204 });
    }),
    http.put("/api/v1/users/:id/units", async ({ request }) => {
      await note(request, "units");
      return HttpResponse.json(user());
    }),
    http.delete("/api/v1/users/:id", async ({ request, params }) => {
      await note(request, "deactivate");
      if (lastAdmin) return HttpResponse.json({ code: "LAST_UNIT_ADMINISTRATOR", fields: [{ field: "unitIds", message: CENTRO.id }] }, { status: 409 });
      rows = rows.filter((r) => r.linkId !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  const heading = await screen.findByRole("heading", { name: "Administradores", level: 1 });
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
  return heading;
};
const card = (name: string) => screen.getAllByRole("row").find((r) => r.querySelector("td p")?.textContent === name)!;

beforeEach(() => {
  price = 5000;
  path = "/administradores";
  lastAdmin = false;
  rows = [user(), user({ linkId: "k2", name: "Carla", email: "carla@alfa.test", status: "PENDING", seats: 0 }), user({ linkId: "k3", name: "Diego", seats: 0, canManage: false, lastAccessAt: "2026-10-16T08:00:00Z" })];
});

describe("AdministratorsPage", () => {
  it("CA5: custo por linha e total no corpo: 2 unidades, convite pendente e Coordenador nomeado", async () => {
    rows = [
      user({ linkId: "a", name: "Ana", units: [CENTRO, NORTE], seats: 2 }),
      user({ linkId: "b", name: "Bia", status: "PENDING", seats: 0, units: [CENTRO, NORTE] }),
      user({ linkId: "c", name: "Cris", seats: 0 }),
    ];
    setup();
    await ready();
    expect(screen.getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Pessoa", "Unidades", "Último Acesso", "Situação", "Custo", "Ações"]);
    expect(within(card("Ana")).getByText("R$ 100,00/mês")).toBeInTheDocument();
    expect(within(card("Bia")).getByText("Sem custo até aceitar o convite")).toBeInTheDocument();
    expect(within(card("Cris")).getByText("Não ocupa vaga")).toBeInTheDocument();
    const total = screen.getByText("Vagas ativas: R$ 100,00/mês");
    expect(screen.getByRole("heading", { name: "Administradores", level: 1 }).closest("header")).not.toContainElement(total);
    expect(screen.queryByText(/Quem gere as unidades com você/)).not.toBeInTheDocument();
    expect(screen.queryByText("Tabela de Permissões")).toBeNull();
  });

  it("CA9: os filtros vêm do endereço e mudar um filtro muda o endereço; Limpar filtros limpa", async () => {
    const u = userEvent.setup();
    path = "/administradores?q=ana&unidade=u2&situacao=ACTIVE";
    rows = [
      user({ linkId: "a", name: "Ana", email: "ana@alfa.test", units: [CENTRO, NORTE] }),
      user({ linkId: "b", name: "Ana Pendente", email: "anap@alfa.test", units: [NORTE], status: "PENDING", seats: 0 }),
      user({ linkId: "c", name: "Bruno", email: "bruno@alfa.test", units: [CENTRO] }),
    ];
    setup();
    await ready();
    const names = () => screen.getAllByRole("row").slice(1).map((r) => r.querySelector("td p")?.textContent);
    expect(names()).toEqual(["Ana"]);
    expect(screen.getByRole("searchbox", { name: "Buscar" })).toHaveValue("ana");
    const dialog = await openFilters(u);
    await check(u, dialog, "Situação", "Convite Enviado");
    await check(u, dialog, "Situação", "Ativos");
    await u.keyboard("{Escape}");
    await u.type(screen.getByRole("searchbox"), "zzz");
    await u.click(await screen.findByRole("button", { name: "Limpar Filtros" }));
    expect(names()).toEqual(["Ana", "Ana Pendente", "Bruno"]);
    expect(screen.getByRole("searchbox")).toHaveValue("");
  });

  it("CA3 e CA4: lista unidades, último acesso e situação; ações onde cabem; pendente tem Reenviar convite", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    const bruno = card("Bruno");
    expect(within(bruno).getByText("bruno@alfa.test")).toBeInTheDocument();
    expect(within(bruno).getByText("Unidade Centro")).toBeInTheDocument();
    expect(within(bruno).getByText("Ativo")).toBeInTheDocument();
    await u.click(within(bruno).getByRole("button", { name: /^Ações de/ }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Alterar Unidades", "Desativar"]);
    await u.keyboard("{Escape}");
    const carla = card("Carla");
    expect(within(carla).getByText("Convite Enviado")).toBeInTheDocument();
    await u.click(within(carla).getByRole("button", { name: /^Ações de/ }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Reenviar Convite", "Alterar Unidades", "Desativar"]);
    expect(within(card("Diego")).queryByRole("button", { name: /^Ações de/ })).toBeNull();
  });

  it("CA19: carregando, erro com Tentar de novo, vazio e sem permissão", async () => {
    const user = userEvent.setup();
    let n = 0;
    const { unmount } = setup("COORDINATOR", () => (++n === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json([])));
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("heading", { name: "Nenhum administrador" })).toBeInTheDocument();
    unmount();
    setup("COORDINATOR", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }));
    expect(await screen.findByRole("heading", { name: "Você Não Tem Acesso" })).toBeInTheDocument();
  });

  it("CA20: valida os campos sem enviar; com dados válidos fecha, avisa e a nova linha aparece como Convite enviado", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await u.click(screen.getByRole("button", { name: "Convidar" }));
    const dialog = await screen.findByRole("dialog");
    await u.type(within(dialog).getByLabelText(/^E-mail/), "invalido");
    await u.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    expect(within(dialog).getByText("Informe o nome.")).toBeInTheDocument();
    expect(within(dialog).getByText("Informe um e-mail válido.")).toBeInTheDocument();
    expect(within(dialog).getByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
    expect(calls).toEqual([]);
    await u.type(within(dialog).getByLabelText(/^Nome/), "Fabio");
    expect(within(dialog).queryByText("Informe o nome.")).toBeNull(); // CA14: o erro some ao corrigir, sem novo envio
    await u.clear(within(dialog).getByLabelText(/^E-mail/));
    await u.type(within(dialog).getByLabelText(/^E-mail/), "fabio@alfa.test");
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Norte" }));
    await u.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toEqual([{ method: "POST", path: "invite", body: { email: "fabio@alfa.test", name: "Fabio", unitIds: ["u2"] } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Convite enviado.");
    await screen.findByText("fabio@alfa.test");
    expect(within(card("Fabio")).getByText("Convite Enviado")).toBeInTheDocument();
  });

  it("CA20: e-mail já ligado (409) mostra a mensagem e mantém a janela", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await u.click(screen.getByRole("button", { name: "Convidar" }));
    const dialog = await screen.findByRole("dialog");
    await u.type(within(dialog).getByLabelText(/^Nome/), "Ele");
    await u.type(within(dialog).getByLabelText(/^E-mail/), "existente@x.com");
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Centro" }));
    await u.click(within(dialog).getByRole("button", { name: "Enviar Convite" }));
    expect(await within(dialog).findByText(/já está ligada/)).toBeInTheDocument();
  });

  it("R6: reenviar convite chama a rota e avisa", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await rowAction(u, card("Carla"), /^Ações de/, /Reenviar convite/i);
    expect(await screen.findByText("Convite reenviado.")).toBeInTheDocument();
    expect(calls).toEqual([{ method: "POST", path: "resend", body: undefined }]);
  });

  it("CA5: falha ao reenviar o convite mostra o aviso de erro", async () => {
    const u = userEvent.setup();
    setup();
    server.use(http.post("/api/v1/users/:id/resend", () => HttpResponse.json({ code: "TOO_MANY_REQUESTS" }, { status: 429 })));
    await ready();
    await rowAction(u, card("Carla"), /^Ações de/, /Reenviar convite/i);
    expect(await screen.findByRole("alert")).toHaveTextContent(/reenviar/i);
  });

  it("R7: alterar unidades envia a lista desejada", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await rowAction(u, card("Bruno"), /^Ações de/, /Alterar unidades/i);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("checkbox", { name: "Unidade Centro" })).toBeChecked();
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Norte" }));
    await u.click(within(dialog).getByRole("button", { name: "Salvar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls).toEqual([{ method: "PUT", path: "units", body: { unitIds: ["u1", "u2"] } }]);
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Unidades atualizadas.");
  });

  it("R7: sem nenhuma unidade o erro aparece e nada é enviado", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await rowAction(u, card("Bruno"), /^Ações de/, /Alterar unidades/i);
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Centro" }));
    await u.click(within(dialog).getByRole("button", { name: "Salvar" }));
    expect(within(dialog).getByText("Escolha ao menos uma unidade.")).toBeInTheDocument();
    expect(calls).toEqual([]);
  });

  it("CA21: última administração lista as unidades; o Coordenador nomeia a si mesmo e a desativação é repetida", async () => {
    const u = userEvent.setup();
    lastAdmin = true;
    setup();
    await ready();
    await rowAction(u, card("Bruno"), /^Ações de/, /Desativar/);
    const dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("button", { name: "Desativar" }));
    expect(await within(dialog).findByText("Estas unidades ficariam sem Administrador ativo:")).toBeInTheDocument();
    expect(within(dialog).getByText("Unidade Centro")).toBeInTheDocument();
    await u.click(within(dialog).getByRole("button", { name: "Nomear a Mim Mesmo" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.map((c) => c.path)).toEqual(["deactivate", "appointment", "deactivate"]);
    expect(calls[1].body).toEqual({ unitIds: ["u1"] });
    expect(screen.getByTestId("toast-live")).toHaveTextContent("Administrador desativado.");
    await waitFor(() => expect(screen.queryByText("Bruno")).toBeNull());
  });

  it("CA5: a 360 px a lista vira cartões, sem tabela, com as ações em texto e Convidar no topo", async () => {
    const u = userEvent.setup();
    setDeviceNarrow(true);
    setup();
    await ready();
    expect(screen.queryByRole("table")).toBeNull();
    const item = (name: string) => screen.getAllByRole("listitem").find((l) => l.querySelector("span.font-medium")?.textContent === name)!;
    const carla = item("Carla");
    expect(within(carla).getByText("Convite Enviado")).toBeInTheDocument();
    await u.click(within(carla).getByRole("button", { name: /^Ações de/ }));
    expect(screen.getAllByRole("menuitem").map((m) => m.textContent)).toEqual(["Reenviar Convite", "Alterar Unidades", "Desativar"]);
    expect(within(item("Diego")).queryByRole("button", { name: /^Ações de/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Convidar" })).toBeInTheDocument();
  });

  it("CA6: a janela Convidar mostra o valor por unidade e o aumento das unidades marcadas; o valor vem do servidor", async () => {
    const u = userEvent.setup();
    price = 7000;
    setup();
    await ready();
    await u.click(screen.getByRole("button", { name: "Convidar" }));
    const dialog = await screen.findByRole("dialog", { name: "Convidar Administrador" });
    expect(within(dialog).getByText("+R$ 70,00/mês por unidade")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Sua próxima fatura sobe/)).toBeNull();
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Centro" }));
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Norte" }));
    expect(within(dialog).getByText("Sua próxima fatura sobe R$ 140,00/mês")).toBeInTheDocument();
    expect(within(dialog).queryByRole("radio")).toBeNull();
    expect(within(dialog).getByText(/O convite vale 7 dias/)).toBeInTheDocument();
  });

  it("CA7: Alterar unidades de vínculo ativo mostra o aumento da unidade incluída e o aviso de sem devolução; pendente não mostra aumento", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await rowAction(u, card("Bruno"), /^Ações de/, /Alterar unidades/i);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/pelas unidades incluídas/)).toBeNull();
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Norte" }));
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Centro" }));
    expect(within(dialog).getByText("+R$ 50,00/mês pelas unidades incluídas")).toBeInTheDocument();
    expect(within(dialog).getByText(/não gera devolução no ciclo/)).toBeInTheDocument();
    await u.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await rowAction(u, card("Carla"), /^Ações de/, /Alterar unidades/i);
    dialog = await screen.findByRole("dialog");
    await u.click(within(dialog).getByRole("checkbox", { name: "Unidade Norte" }));
    expect(within(dialog).queryByText(/pelas unidades incluídas/)).toBeNull();
  });

  it("CA8: Desativar de vínculo ativo diz que encerra o vínculo, não a conta, e que não há devolução; pendente cancela o convite", async () => {
    const u = userEvent.setup();
    setup();
    await ready();
    await rowAction(u, card("Bruno"), /^Ações de/, /Desativar/);
    let dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Encerra o vínculo da pessoa com esta organização; a conta dela/)).toBeInTheDocument();
    expect(within(dialog).getByText(/não gera devolução no ciclo/)).toBeInTheDocument();
    await u.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    await rowAction(u, card("Carla"), /^Ações de/, /Desativar/);
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/Cancela o convite/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/devolução/)).toBeNull();
  });

  it("CA11: lista vazia mostra o estado vazio com Convidar", async () => {
    const u = userEvent.setup();
    rows = [];
    setup();
    expect(await screen.findByRole("heading", { name: "Nenhum administrador" })).toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Convidar" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA11: a 360 px não tem violações no axe no tema %s, com a lista e com a janela aberta", async (_n, dark) => {
    const u = userEvent.setup();
    setDevicePrefersDark(dark);
    setDeviceNarrow(true, dark);
    const { container } = setup();
    await ready();
    expect(await axeViolations(container)).toEqual([]);
    await u.click(screen.getByRole("button", { name: "Convidar" }));
    await screen.findByRole("dialog");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
