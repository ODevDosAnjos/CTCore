import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter, Route, Routes } from "react-router";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { platformTerms, resetPlatformDocuments, setMockDocumentVersion } from "@/mocks/platformDocuments";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PlatformTermsPage } from "./PlatformTermsPage";

// RF-PNL-07 (CA9, CA12): novo aceite do Coordenador.
function setup(over: Parameters<typeof server.use> = []) {
  queryClient.clear();
  const out = (r: { status: number; body?: unknown }) => HttpResponse.json(r.body as object, { status: r.status });
  server.use(
    ...over,
    http.get("/api/v1/organization/platform-terms", () => out(platformTerms("COORDINATOR", "c", "GET", {}))),
    http.post("/api/v1/organization/platform-terms", async ({ request }) => out(platformTerms("COORDINATOR", "c", "POST", (await request.json()) as Record<string, unknown>))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/aceite-documentos"]}>
        <SessionProvider>
          <Routes>
            <Route path="/aceite-documentos" element={<PlatformTermsPage />} />
            <Route path="/" element={<h1>Início</h1>} />
          </Routes>
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  resetPlatformDocuments();
  setMockDocumentVersion("TERMS", 2, "## Mudança\n\nTexto novo dos Termos de uso.");
});

describe("PlatformTermsPage (RF-PNL-07)", () => {
  it("CA9: lê, marca e aceita; depois vai ao Início", async () => {
    const user = userEvent.setup();
    setup();
    const box = await screen.findByRole("checkbox", { name: /Termos de uso \(versão 2\)/ });
    expect(screen.getByRole("button", { name: "Aceitar e Continuar" })).toBeDisabled();
    expect(await axeViolations(document.body)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Ler os Termos de uso" }));
    expect(within(await screen.findByRole("dialog")).getByText("Texto novo dos Termos de uso.")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(box);
    await user.click(screen.getByRole("button", { name: "Aceitar e Continuar" }));
    expect(await screen.findByRole("heading", { name: "Início" })).toBeInTheDocument();
  });

  it("CA9: versão que mudou depois de a tela abrir volta desmarcada", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(await screen.findByRole("checkbox", { name: /versão 2/ }));
    setMockDocumentVersion("TERMS", 3);
    await user.click(screen.getByRole("button", { name: "Aceitar e Continuar" }));
    expect(await screen.findByRole("checkbox", { name: /versão 3/ })).not.toBeChecked();
    expect(screen.getByText(/Saiu uma versão nova/)).toBeInTheDocument();
  });

  it("CA12: erro e sem permissão", async () => {
    const first = setup([http.get("/api/v1/organization/platform-terms", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    first.unmount();
    setup([http.get("/api/v1/organization/platform-terms", () => new HttpResponse(null, { status: 403 }))]);
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });
});
