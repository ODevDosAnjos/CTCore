import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { documentVersion, platformDocuments, resetPlatformDocuments, setMockDocumentVersion } from "@/mocks/platformDocuments";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-07 na tela (CA2, CA4, CA12): só o Dono; estados; publicar versão nova.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({ account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" }, links: [], activeLinkId: null, twoFactor: { enabled: true, required: true }, platform: { role } });

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  queryClient.clear();
  const out = (r: { status: number; body?: unknown }) => HttpResponse.json(r.body as object, { status: r.status });
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/documents", () => out(platformDocuments(role, "GET", null, {}))),
    http.get("/api/v1/platform/documents/:kind", ({ params }) => out(platformDocuments(role, "GET", String(params.kind), {}))),
    http.post("/api/v1/platform/documents/:kind/versions", async ({ request, params }) => out(platformDocuments(role, "POST", String(params.kind), (await request.json()) as Record<string, unknown>))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/modelos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

beforeEach(() => resetPlatformDocuments());

describe("PlatformDocumentsPage (RF-PNL-07)", () => {
  it("CA2: os cinco documentos e os seis e-mails na versão 1, sem violação de axe", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Plataforma › Modelos", level: 1 })).toBeInTheDocument();
    expect(await screen.findAllByRole("button", { name: /^Editar / })).toHaveLength(11);
    expect(screen.getAllByText("01/09/2026")).toHaveLength(3);
    expect(screen.getAllByText("Texto inicial")).toHaveLength(8);
    expect(screen.getAllByText("Coordenadores no próximo login")).toHaveLength(2);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA3, CA4: texto igual é recusado; texto novo publica a versão 2", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("button", { name: "Editar Termo de matrícula" }));
    const dialog = within(await screen.findByRole("dialog"));
    const body = await dialog.findByRole("textbox", { name: /^Texto/ });
    await user.click(dialog.getByRole("button", { name: "Publicar Nova Versão" }));
    expect(dialog.getByText("O texto é igual ao atual.")).toBeInTheDocument();
    await user.type(body, " Mais uma cláusula.");
    await user.click(dialog.getByRole("button", { name: "Publicar Nova Versão" }));
    expect(await screen.findByText("Nova versão publicada.")).toBeInTheDocument();
    expect(documentVersion("ENROLLMENT")).toBe(2);
  });

  it("CA4: depois do 409, reabrir traz o texto publicado por outra pessoa", async () => {
    const user = userEvent.setup();
    setup();
    const open = async () => {
      await user.click(await screen.findByRole("button", { name: "Editar Termo de matrícula" }));
      return within(await screen.findByRole("dialog"));
    };
    let dialog = await open();
    const body = await dialog.findByRole("textbox", { name: /^Texto/ });
    setMockDocumentVersion("ENROLLMENT", 2, "Texto publicado por outra pessoa.");
    await user.type(body, " Minha cláusula.");
    await user.click(dialog.getByRole("button", { name: "Publicar Nova Versão" }));
    expect(await dialog.findByRole("alert")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Cancelar" }));
    dialog = await open();
    await waitFor(() => expect(dialog.getByRole("textbox", { name: /^Texto/ })).toHaveValue("Texto publicado por outra pessoa."));
  });

  it("CA1: o Suporte não vê o item do menu e a tela fica sem permissão", async () => {
    setup("SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Modelos" })).not.toBeInTheDocument();
  });

  it("CA12: erro ao carregar", async () => {
    setup("OWNER", [http.get("/api/v1/platform/documents", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });
});
