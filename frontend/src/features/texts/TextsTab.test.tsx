import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { mockPermissions } from "@/mocks/permissions";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { expectTeacherAtHome, portalShellOk } from "@/test/portalShell";
import { axeViolations } from "@/test/axe";
import { LocationProbe, currentLocation } from "@/test/location";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import type { TextModel, TextModelList } from "./useTexts";

const session = (role: string): SessionView => ({
  account: { id: "a", email: "x@x.com", name: "X" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role, unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
});
const REMINDER = ["nome", "valor", "vencimento", "unidade", "descricao", "link_pagamento"];
const model = (key: string, group: TextModel["group"], fields: string[], subject: string, body: string, custom: TextModel["custom"] = null): TextModel => ({
  key,
  group,
  fields,
  platform: { subject, body },
  custom,
  updatedAt: custom ? "2026-04-01T12:00:00Z" : null,
  updatedBy: custom ? "Ana" : null,
});
const initial = (): TextModel[] => [
  model("REMINDER_DUE", "REMINDERS", REMINDER, "Vence Hoje", "Sua cobrança {descricao} de {valor} vence hoje."),
  model("WELCOME", "WELCOME", ["nome", "unidade"], "Bem-vindo(a)", "Olá, {nome}!"),
  model("ANNOUNCEMENT_GENERAL", "ANNOUNCEMENTS", ["unidade"], "Comunicado: Aviso Geral", "Aviso de {unidade}.", { subject: "Meu aviso", body: "Texto próprio de {unidade}." }),
];

let models: TextModel[];
let puts: { key: string; body: { subject: string; body: string } }[];
let deletes: string[];

function setup(role: string, over: { get?: () => Response | Promise<Response>; put?: () => Response | undefined; at?: string } = {}) {
  queryClient.clear(); // cada abertura nova começa sem dado guardado
  models = initial();
  puts = [];
  deletes = [];
  const list = (): TextModelList => ({ canManage: role === "COORDINATOR", models });
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    portalShellOk, // o Professor usa a moldura do portal (issue 789)
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions(role) })),
    http.get("/api/v1/units/reachable", () => HttpResponse.json({ allUnits: false, units: [] })),
    http.get("/api/v1/organization/texts", over.get ?? (() => HttpResponse.json(list()))),
    http.put("/api/v1/organization/texts/:key", async ({ request, params }) => {
      const body = (await request.json()) as { subject: string; body: string };
      puts.push({ key: params.key as string, body });
      const failure = over.put?.();
      if (failure) return failure;
      const i = models.findIndex((m) => m.key === params.key);
      models[i] = { ...models[i], custom: body, updatedAt: "2026-05-01T12:00:00Z", updatedBy: "X" };
      return HttpResponse.json(models[i]);
    }),
    http.delete("/api/v1/organization/texts/:key", ({ params }) => {
      deletes.push(params.key as string);
      const i = models.findIndex((m) => m.key === params.key);
      models[i] = { ...models[i], custom: null, updatedAt: null, updatedBy: null };
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[over.at ?? "/configuracoes/organizacao?aba=textos"]}>
        <LocationProbe />
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const ready = async () => {
  await screen.findByRole("heading", { name: /^Organização$/i, level: 1 });
  // O título é o mesmo em todas as abas: espera o conteúdo da aba.
  await waitFor(() => expect(screen.queryByText("Carregando…")).toBeNull());
};
const open = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(await screen.findByRole("button", { name: new RegExp(`^${name}`) }));
};

describe("TextsTab", () => {
  it("CA9, CA10, CA11: sem subtítulo, lista única na ordem do canvas com selos, sem botão Editar, e o primeiro modelo já aberto", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    expect(screen.queryByText(/Nove modelos que a organização edita/)).not.toBeInTheDocument();
    const items = within(screen.getByRole("navigation", { name: /^Modelos de Texto$/i })).getAllByRole("button");
    expect(items.map((b) => b.textContent)).toEqual(["Boas-vindasTexto da Plataforma", "Lembrete: no DiaTexto da Plataforma", "Comunicado: Aviso GeralEditado"]);
    expect(screen.queryByRole("button", { name: /^Editar/ })).toBeNull();
    expect(items[0]).toHaveAttribute("aria-current", "true");
    expect(await screen.findByLabelText("Texto do E-mail")).toHaveValue("Olá, {nome}!");
    expect(screen.queryByRole("button", { name: /^Voltar ao Texto da Plataforma$/i })).toBeNull();
    expect(screen.queryByText(/Última alteração/)).toBeNull();
    await user.click(items[2]);
    expect(items[2]).toHaveAttribute("aria-current", "true");
    expect(items[0]).not.toHaveAttribute("aria-current");
    expect(await screen.findByText(/Última alteração em .+ às \d\dh\d\d por Ana/)).toBeInTheDocument();
    expect(screen.getByText("Campos:")).toBeInTheDocument();
  });

  it("CA10: abre o editor com a prévia, que muda ao digitar; clicar num campo o insere; Salvar texto envia o PUT e confirma", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await open(user, "Lembrete: no Dia");
    const body = await screen.findByLabelText("Texto do E-mail");
    expect(body).toHaveValue("Sua cobrança {descricao} de {valor} vence hoje.");
    const preview = screen.getByRole("region", { name: /^Prévia$/i });
    expect(preview).toHaveTextContent("Sua cobrança Jiu-Jitsu de R$ 180,00 vence hoje.");
    expect(screen.getByRole("button", { name: /^Salvar texto$/i })).toBeDisabled();

    await user.clear(body);
    await user.type(body, "Oi ");
    await user.click(screen.getByRole("button", { name: /^Inserir o campo nome$/i }));
    expect(body).toHaveValue("Oi {nome}");
    expect(preview).toHaveTextContent("Oi Marina");
    expect(within(preview).getByText("feito com ctcore")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^Salvar texto$/i }));
    expect(await screen.findByText("Texto salvo.")).toBeInTheDocument();
    expect(puts).toEqual([{ key: "REMINDER_DUE", body: { subject: "Vence Hoje", body: "Oi {nome}" } }]);
    expect(screen.getByRole("button", { name: /^Lembrete: no dia/i })).toHaveTextContent("Editado");
    expect(screen.getByRole("button", { name: /^Salvar texto$/i })).toBeDisabled();
  });

  it("CA15: voltar ao texto da plataforma só envia o DELETE depois de confirmar; cancelar não envia nada", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR");
    await ready();
    await open(user, "Comunicado: Aviso Geral");
    const body = await screen.findByLabelText("Texto do E-mail");
    expect(body).toHaveValue("Texto próprio de {unidade}.");
    await user.click(screen.getByRole("button", { name: /^Voltar ao Texto da Plataforma$/i }));
    await user.click(await screen.findByRole("button", { name: /^Cancelar$/i }));
    expect(deletes).toEqual([]);
    expect(body).toHaveValue("Texto próprio de {unidade}.");

    await user.click(screen.getByRole("button", { name: /^Voltar ao Texto da Plataforma$/i }));
    await user.click(await screen.findByRole("button", { name: /^Voltar ao Padrão$/i }));
    await waitFor(() => expect(deletes).toEqual(["ANNOUNCEMENT_GENERAL"]));
    expect(await screen.findByText("O texto da plataforma voltou a valer.")).toBeInTheDocument();
    expect(screen.getByLabelText("Texto do E-mail")).toHaveValue("Aviso de {unidade}.");
    expect(screen.queryByRole("button", { name: /^Voltar ao Texto da Plataforma$/i })).toBeNull();
  });

  it("CA16: o 400 do servidor aparece junto do campo e o foco vai a ele", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { put: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "body", message: "campo automático desconhecido: {cpf}" }] }, { status: 400 }) });
    await ready();
    await open(user, "Boas-vindas");
    const body = await screen.findByLabelText("Texto do E-mail");
    await user.type(body, " {{cpf}");
    await user.click(screen.getByRole("button", { name: /^Salvar texto$/i }));
    expect(await screen.findByText(/Confira o texto/)).toBeInTheDocument();
    expect(body).toHaveFocus();
    expect(body).toHaveAccessibleDescription(/Confira o texto/);
  });

  it("CA16: texto igual ao da plataforma recusado mostra a explicação própria", async () => {
    const user = userEvent.setup();
    setup("COORDINATOR", { put: () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "body", message: "igual ao texto da plataforma" }] }, { status: 400 }) });
    await ready();
    await open(user, "Boas-vindas");
    await user.type(await screen.findByLabelText("Texto do E-mail"), "x");
    await user.click(screen.getByRole("button", { name: /^Salvar texto$/i }));
    expect(await screen.findByText(/igual ao da plataforma/)).toBeInTheDocument();
  });

  it("CA11: o Administrador vê o mesmo layout com campos e Salvar texto desabilitados e o aviso de somente leitura", async () => {
    setup("ADMINISTRATOR");
    await ready();
    expect(await screen.findByLabelText("Texto do E-mail")).toBeDisabled();
    expect(screen.getByLabelText("Assunto")).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Salvar texto$/i })).toBeDisabled();
    expect(screen.getByText(/só o Coordenador altera/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Voltar ao Texto da Plataforma$/i })).toBeNull();
    expect(screen.getByRole("button", { name: /^Inserir o campo nome$/i })).toBeDisabled();
  });

  it("CA17: carregando, erro com nova tentativa, vazio e sem permissão", async () => {
    const user = userEvent.setup();
    let calls = 0;
    const first = setup("COORDINATOR", { get: () => (++calls === 1 ? HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 }) : HttpResponse.json({ canManage: true, models: [] })) });
    expect(screen.getByRole("status")).toHaveTextContent("Carregando");
    const retry = await screen.findByRole("button", { name: /^Tentar de Novo$/i });
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
    await user.click(retry);
    expect(await screen.findByRole("heading", { name: /^Nenhum Modelo de Texto$/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
    first.unmount();
    setup("COORDINATOR", { get: () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 }) });
    expect(await screen.findByRole("heading", { name: /^Você Não Tem Acesso$/i })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: /^Seções da Organização$/i })).toBeInTheDocument();
  });

  it("#747 CA5, CA6: o endereço antigo leva à aba Textos, com Organização marcada no menu; Professor não entra", async () => {
    for (const role of ["COORDINATOR", "ADMINISTRATOR"]) {
      const view = setup(role, { at: "/configuracoes/textos" });
      await ready();
      expect(currentLocation().pathname + currentLocation().search).toBe("/configuracoes/organizacao?aba=textos");
      expect(screen.getByRole("tab", { name: /^Textos$/i })).toHaveAttribute("aria-selected", "true");
      expect(screen.getAllByRole("link", { name: /^Organização$/i })[0]).toHaveAttribute("aria-current", "page");
      expect(screen.queryByRole("link", { name: /^Textos$/i })).toBeNull();
      view.unmount();
    }
    for (const at of ["/configuracoes/textos", "/configuracoes/organizacao?aba=textos"]) {
      const view = setup("TEACHER", { at });
      await expectTeacherAtHome();
      expect(screen.queryByRole("tablist")).toBeNull();
      view.unmount();
    }
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA17: a 360 px não tem violações no axe no tema %s, para quem edita e para quem consulta", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const first = setup("COORDINATOR");
    await ready();
    await open(user, "Lembrete: no Dia");
    await screen.findByLabelText("Texto do E-mail");
    expect(await axeViolations(first.container)).toEqual([]);
    first.unmount();
    const second = setup("ADMINISTRATOR");
    await ready();
    await open(user, "Comunicado: Aviso Geral");
    await screen.findByLabelText("Texto do E-mail");
    expect(await axeViolations(second.container)).toEqual([]);
  });
});
