import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { App } from "@/App";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { queryClient } from "@/lib/queryClient";
import { mockPermissions } from "@/mocks/permissions";
import { platformPrices, resetPlatformPrices, setMockScheduledPrice } from "@/mocks/platformPrices";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { ThemeProvider } from "@/theme/ThemeProvider";

// RF-PNL-06 na tela (CA1, CA2, CA4, CA6, CA10): só o Dono; estados; validação, programar e cancelar.
const session = (role: "OWNER" | "SUPPORT"): SessionView => ({
  account: { id: "a", email: "plataforma@x.example", name: "Vitor Lima" },
  links: [],
  activeLinkId: null,
  twoFactor: { enabled: true, required: true },
  platform: { role },
});

function setup(role: "OWNER" | "SUPPORT" = "OWNER", over: Parameters<typeof server.use> = []) {
  queryClient.clear();
  const out = (r: { status: number; body?: unknown }) => (r.body ? HttpResponse.json(r.body, { status: r.status }) : new HttpResponse(null, { status: r.status }));
  server.use(
    ...over,
    http.get("/api/v1/auth/session", () => HttpResponse.json(session(role))),
    http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: mockPermissions("COORDINATOR") })),
    http.get("/api/v1/platform/prices", () => out(platformPrices(role, "GET", null, {}))),
    http.post("/api/v1/platform/prices", async ({ request }) => out(platformPrices(role, "POST", null, (await request.json()) as Record<string, unknown>))),
    http.delete("/api/v1/platform/prices/:id", ({ params }) => out(platformPrices(role, "DELETE", String(params.id), {}))),
  );
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={["/plataforma/precos"]}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

const card = async (name: string) => within(await screen.findByRole("region", { name }));
const scheduled = { id: "00000000-0000-0000-0000-d00000000009", baseCents: 20000, seatCents: 6000, effectiveFrom: "2026-07-20", announcedAt: "2026-06-10T15:00:00Z" };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-06-15T15:00:00Z"));
  resetPlatformPrices();
});
afterEach(() => vi.useRealTimers());

describe("PlatformPricesPage (RF-PNL-06)", () => {
  it("CA2: preço de lançamento sem data e nenhum programado, sem violação de axe", async () => {
    setup();
    expect(await screen.findByRole("heading", { name: "Plataforma › Preços", level: 1 })).toBeInTheDocument();
    const current = await card("Em Vigor");
    for (const text of [/150,00/, /50,00/, "Preço de lançamento"]) expect(current.getAllByText(text).length).toBeGreaterThan(0);
    expect((await card("Programado")).getByText("Nenhum preço programado.")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Preços" }).length).toBeGreaterThan(0);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("CA1: o Suporte não vê o item do menu e a tela fica sem permissão", async () => {
    setup("SUPPORT");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Preços" })).not.toBeInTheDocument();
  });

  it("CA10: erro ao carregar", async () => {
    setup("OWNER", [http.get("/api/v1/platform/prices", () => new HttpResponse(null, { status: 500 }))]);
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
  });

  it("CA4, CA10: valida antes de enviar, mostra o erro do servidor no campo, programa e esconde o botão", async () => {
    const user = userEvent.setup();
    let refuse = true;
    setup("OWNER", [
      http.post("/api/v1/platform/prices", () => {
        if (!refuse) return undefined;
        refuse = false;
        return HttpResponse.json({ code: "VALIDATION_ERROR", message: "x", changed: false, fields: [{ field: "effectiveFrom", message: "x" }], traceId: "t" }, { status: 400 });
      }),
    ]);
    await user.click(await screen.findByRole("button", { name: "Programar novo preço" }));
    const dialog = within(await screen.findByRole("dialog"));
    await user.click(dialog.getByRole("button", { name: "Programar" }));
    expect(dialog.getByText("Informe o valor da base, de R$ 0,01 a R$ 10.000,00.")).toBeInTheDocument();
    expect(dialog.getByText("Informe o valor da vaga, até R$ 10.000,00.")).toBeInTheDocument();
    const dateError = "Escolha uma data a 30 dias ou mais de hoje.";
    expect(dialog.getByText(dateError)).toBeInTheDocument();
    await user.type(dialog.getByLabelText(/^Base/), "20000");
    await user.type(dialog.getByLabelText(/^Vaga/), "6000");
    await user.type(dialog.getByLabelText(/^Início/), "2026-07-15");
    await user.click(dialog.getByRole("button", { name: "Programar" }));
    expect(await dialog.findByText(dateError)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Programar" }));
    expect(await screen.findByText("Preço programado.")).toBeInTheDocument();
    expect(await (await card("Programado")).findByText("15/07/2026")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Programar novo preço" })).not.toBeInTheDocument();
  });

  it("CA6: cancela com confirmação e volta a oferecer a programação", async () => {
    const user = userEvent.setup();
    setMockScheduledPrice(scheduled);
    setup();
    const next = await card("Programado");
    expect(next.getByText("Aviso enviado em 10/06/2026.")).toBeInTheDocument();
    await user.click(next.getByRole("button", { name: "Cancelar preço programado" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Não" })).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Sim, Cancelar" }));
    expect(await screen.findByText("Preço programado cancelado.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Programar novo preço" })).toBeInTheDocument();
  });
});
