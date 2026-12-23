import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-13: Plataforma › Sugestões, dentro da moldura da plataforma.
const staff = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});
const coordinator: SessionView = {
  account: { id: "b", email: "c@x.example", name: "Ana Lima" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: true, required: true },
};
const failure = (status: number, code: string) => HttpResponse.json({ code, message: "x", changed: false, fields: [], traceId: "t" }, { status });
const row = (n: number, organizationName: string, area: string, status: string, text: string) => ({
  id: `00000000-0000-0000-0000-00000000000${n}`,
  organizationId: "00000000-0000-0000-0000-000000000003",
  organizationName,
  area,
  text,
  status,
  createdAt: "2026-10-27T15:00:00Z",
});
const ITEMS = [row(1, "Academia Alfa", "finance", "RECEIVED", "Relatório de inadimplência por unidade."), row(2, "Dojo Gama", "people", "PLANNED", "Importar alunos de uma planilha.")];
const page = (items: unknown[]) => HttpResponse.json({ items, page: 1, size: 25, total: items.length });

function Where() {
  const l = useLocation();
  return <span data-testid="where">{l.pathname + l.search}</span>;
}

function setup(list: (request: Request) => Response | Promise<Response> = () => page(ITEMS), session: SessionView = staff("OWNER"), path = "/plataforma/sugestoes") {
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/suggestions", ({ request }) => list(request)),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>
        <SessionProvider>
          <App />
          <Where />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const ready = () => screen.findByRole("heading", { name: "Plataforma › Sugestões", level: 1 });
const rowOf = (name: string) => screen.getAllByRole("row").find((r) => within(r).queryByText(name)) as HTMLElement;

beforeEach(() => localStorage.clear());

describe("PlatformSuggestionsPage (RF-PNL-13)", () => {
  it.each(["OWNER", "SUPPORT"] as const)("CA7, CA10: %s vê o item no menu e a tabela com organização, área, texto, data e situação em seletor, sem a pessoa", async (role) => {
    setup(undefined, staff(role));
    await ready();
    await screen.findByText("Academia Alfa");
    const nav = screen.getAllByRole("navigation", { name: "Menu Principal" })[0];
    expect(within(nav).getByRole("link", { name: "Sugestões" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Organização", "Área", "Sugestão", "Data", "Situação"]);
    const alfa = within(rowOf("Academia Alfa"));
    expect(alfa.getByText("Financeiro")).toBeInTheDocument();
    expect(alfa.getByText("Relatório de inadimplência por unidade.")).toBeInTheDocument();
    expect(alfa.getByText("27/10/2026")).toBeInTheDocument();
    expect(alfa.getByRole("combobox", { name: "Situação da sugestão de Academia Alfa" })).toHaveValue("RECEIVED");
    expect(within(rowOf("Dojo Gama")).getByRole("combobox")).toHaveValue("PLANNED");
  });

  it("CA7: trocar a situação chama o PUT, avisa 'Situação atualizada.' e a linha mostra a nova situação", async () => {
    const user = userEvent.setup();
    let status = "RECEIVED";
    let sent: unknown;
    server.use(
      http.put("/api/v1/platform/suggestions/:id/status", async ({ request }) => {
        sent = await request.json();
        status = (sent as { status: string }).status;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    setup(() => page([row(1, "Academia Alfa", "finance", status, "Relatório de inadimplência por unidade.")]));
    await ready();
    await user.selectOptions(await screen.findByRole("combobox", { name: /Academia Alfa/ }), "IN_REVIEW");
    expect(await screen.findByText("Situação atualizada.")).toBeInTheDocument();
    expect(sent).toEqual({ status: "IN_REVIEW" });
    expect(await screen.findByRole("combobox", { name: /Academia Alfa/ })).toHaveValue("IN_REVIEW");
  });

  it("CA7: erro da troca mostra a mensagem e mantém a situação anterior", async () => {
    const user = userEvent.setup();
    server.use(http.put("/api/v1/platform/suggestions/:id/status", () => failure(500, "INTERNAL")));
    setup();
    await ready();
    await user.selectOptions(await screen.findByRole("combobox", { name: /Academia Alfa/ }), "DONE");
    expect(await screen.findByText(/Não foi possível atualizar a situação/)).toBeInTheDocument();
    expect(await screen.findByRole("combobox", { name: /Academia Alfa/ })).toHaveValue("RECEIVED");
  });

  it("CA8: os filtros de situação e de área vão ao servidor e ao endereço; Limpar volta à lista toda", async () => {
    const user = userEvent.setup();
    const asked: string[] = [];
    setup((request) => {
      asked.push(new URL(request.url).search);
      return page(ITEMS);
    });
    await ready();
    await screen.findByText("Academia Alfa");
    await user.click(screen.getByRole("button", { name: /^Filtros/ }));
    await user.click(screen.getByRole("checkbox", { name: "Planejada" }));
    await user.click(screen.getByRole("checkbox", { name: "Pessoas" }));
    expect(screen.getByTestId("where")).toHaveTextContent("situacao=PLANNED");
    expect(screen.getByTestId("where")).toHaveTextContent("area=people");
    await vi.waitFor(() => expect(asked.at(-1)).toMatch(/status=PLANNED/));
    expect(asked.at(-1)).toMatch(/area=people/);
    await user.click(screen.getByRole("button", { name: "Limpar" }));
    expect(screen.getByTestId("where")).not.toHaveTextContent("situacao=");
    expect(screen.getByTestId("where")).not.toHaveTextContent("area=");
  });

  it("CA8: o endereço com filtros recarregado pede os mesmos filtros", async () => {
    const asked: string[] = [];
    setup((request) => {
      asked.push(new URL(request.url).search);
      return page(ITEMS);
    }, staff("OWNER"), "/plataforma/sugestoes?situacao=DONE&area=finance");
    await ready();
    await vi.waitFor(() => expect(asked.at(-1)).toMatch(/status=DONE.*area=finance|area=finance.*status=DONE/));
  });

  it("CA9: lista vazia mostra o estado vazio", async () => {
    setup(() => page([]));
    expect(await screen.findByText("Nenhuma Sugestão")).toBeInTheDocument();
  });

  it("CA9: erro com nova tentativa só na área central", async () => {
    const user = userEvent.setup();
    let n = 0;
    setup(() => (n++ === 0 ? failure(500, "INTERNAL") : page(ITEMS)));
    await user.click(await screen.findByRole("button", { name: /Tentar de Novo/ }));
    expect(await screen.findByText("Academia Alfa")).toBeInTheDocument();
  });

  it("CA9: 403 do servidor mostra o estado sem permissão", async () => {
    setup(() => failure(403, "FORBIDDEN"));
    expect(await screen.findByText(/não tem acesso|sem permissão|Sem Acesso/i)).toBeInTheDocument();
  });

  it("CA10: quem tem vínculo abre /plataforma/sugestoes e vê página não encontrada", async () => {
    setup(undefined, coordinator);
    expect(await screen.findByRole("heading", { name: "Página Não Encontrada", level: 1 })).toBeInTheDocument();
  });

  it.each([false, true])("CA11: axe sem violações (escuro: %s)", async (dark) => {
    setDevicePrefersDark(dark);
    const { container } = setup();
    await ready();
    await screen.findByText("Academia Alfa");
    expect(await axeViolations(container)).toEqual([]);
  });
});
