import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { currentLocation, LocationProbe } from "@/test/location";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PaymentDialog } from "./PaymentDialog";
import type { PaymentOptions } from "./usePortalPayment";

const options = (over: Partial<PaymentOptions> = {}): PaymentOptions => ({
  online: true,
  unit: { id: "u1", name: "Centro" },
  totalCents: 8000,
  pendingBoleto: null,
  returns: [],
  charges: [
    { chargeId: "c1", studentId: "s1", studentName: "Filho Um", referenceLabel: "Judô · 10/2026", dueOn: "2026-10-10", amountCents: 5000, paymentUnderReview: false },
    { chargeId: "c2", studentId: "s2", studentName: "Filho Dois", referenceLabel: "Kimono", dueOn: "2026-10-20", amountCents: 3000, paymentUnderReview: false },
  ],
  ...over,
});
const serveOptions = (res: () => Response) => server.use(http.get("/api/v1/portal/payments/options", res));
const posts: { id: string; chargeIds: string[] }[] = [];
const servePay = (...replies: (() => Response)[]) => {
  let n = 0;
  server.use(
    http.post("/api/v1/portal/payments", async ({ request }) => {
      posts.push((await request.json()) as (typeof posts)[number]);
      return replies[Math.min(n++, replies.length - 1)]();
    }),
  );
};
const started = () => HttpResponse.json({ id: "x", status: "CREATED", result: "WAITING", checkoutUrl: "/simulador/pagamento/abc" }, { status: 201 });
const fail = (status: number, code: string) => () => HttpResponse.json({ code, message: "x", changed: false, fields: [], traceId: "t" }, { status });
const view = (onChanged = vi.fn(), onClose = vi.fn()) =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <MemoryRouter initialEntries={["/portal/financeiro"]}>
          <PaymentDialog chargeIds={["c1", "c2"]} showStudent onClose={onClose} onChanged={onChanged} />
          <LocationProbe />
        </MemoryRouter>
      </ToastProvider>
    </ThemeProvider>,
  );
const payButton = () => screen.findByRole("button", { name: /^Pagar R\$\s80,00$/ });

// RF-PAG-02 (issues 98 e 1005): janela "Pagar".
describe("PaymentDialog (RF-PAG-02)", () => {
  beforeEach(() => {
    posts.length = 0;
  });

  it("cobranças com o nome de cada filho, total único, quem processa e um botão; sem escolha de meio nem taxa", async () => {
    serveOptions(() => HttpResponse.json(options()));
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    const list = within(await dialog.findByRole("list", { name: "Cobranças Deste Pagamento" }));
    expect(list.getByText(/Judô · 10\/2026 · Filho Um/)).toBeInTheDocument();
    expect(list.getByText(/Kimono · Filho Dois/)).toBeInTheDocument();
    expect(dialog.getByText(/^R\$\s80,00$/)).toBeInTheDocument();
    expect(dialog.queryAllByRole("radio")).toHaveLength(0);
    expect(dialog.getByText("Você escolhe o meio de pagamento na página do Mercado Pago.")).toBeInTheDocument();
    expect(await payButton()).toBeInTheDocument();
    expect(screen.getByRole("dialog").textContent).not.toMatch(/taxa|boleto|débito automático|whatsapp/i);
  });

  it("Pagar envia o id da janela e as cobranças, sem meio nem valor, e vai para a página do provedor", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(started);
    const onClose = vi.fn();
    const user = userEvent.setup();
    view(vi.fn(), onClose);
    await user.click(await payButton());
    await waitFor(() => expect(currentLocation().pathname).toBe("/simulador/pagamento/abc"));
    expect(posts).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), chargeIds: ["c1", "c2"] }]);
    expect(onClose).toHaveBeenCalled();
  });

  it("R9: com boleto aberto avisa antes de pagar de novo, com o caminho para abri-lo", async () => {
    serveOptions(() => HttpResponse.json(options({ pendingBoleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } })));
    view();
    expect(await screen.findByText(/Boleto gerado, aguardando confirmação, com vencimento em 11\/12\/2026/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir boleto" })).toHaveAttribute("href", "https://boleto.test/1");
    expect(await payButton()).toBeEnabled();
  });

  it("#1187 CA6: boleto que não vale mais avisa para não pagar e não tem link", async () => {
    serveOptions(() => HttpResponse.json(options({ pendingBoleto: { dueOn: "2026-12-11", url: null, outdated: true } })));
    view();
    expect(await screen.findByText(/O boleto com vencimento em 11\/12\/2026 não vale mais.+Não o pague/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Abrir boleto" })).toBeNull();
    expect(await payButton()).toBeEnabled();
    await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
  });

  it("#1187 D5: pagamento em conferência diz de qual cobrança é, sem impedir de pagar; com uma cobrança só, não repete o nome", async () => {
    const [first, second] = options().charges;
    serveOptions(() => HttpResponse.json(options({ charges: [first, { ...second, paymentUnderReview: true }] })));
    const { unmount } = view();
    const notice = await screen.findByText(/Já há um pagamento desta cobrança em conferência com a academia\. Fale com ela antes de pagar de novo\./);
    expect(notice).toHaveTextContent(/^Kimono: /);
    expect(await payButton()).toBeEnabled();
    await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
    unmount();
    serveOptions(() => HttpResponse.json(options({ charges: [{ ...second, paymentUnderReview: true }] })));
    view();
    expect(await screen.findByText(/^Já há um pagamento desta cobrança/)).toBeInTheDocument();
  });

  it("503 e 422 mostram a mensagem sem fechar; tentar de novo usa o mesmo id", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(fail(503, "PAYMENT_UNAVAILABLE"), fail(422, "PAYMENT_METHOD_DISABLED"), started);
    const user = userEvent.setup();
    view();
    await user.click(await payButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("O pagamento online está fora do ar. Tente de novo em alguns minutos.");
    await user.click(await payButton());
    expect(await screen.findByText(/Os meios de pagamento online foram desligados/)).toBeInTheDocument();
    await user.click(await payButton());
    await waitFor(() => expect(posts).toHaveLength(3));
    expect(new Set(posts.map((p) => p.id)).size).toBe(1);
  });

  it("409 ao confirmar mostra que a cobrança não está mais em aberto e recarrega o Financeiro", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(fail(409, "CHARGE_NOT_PAYABLE"));
    const onChanged = vi.fn();
    const user = userEvent.setup();
    view(onChanged);
    await user.click(await payButton());
    expect(await screen.findByText("Esta Cobrança Não Está Mais em Aberto")).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /^Pagar R\$/ })).toBeNull();
  });

  it("com o pagamento online fora abre a janela do Pix na chave", async () => {
    serveOptions(() => HttpResponse.json(options({ online: false })));
    server.use(http.get("/api/v1/portal/charges/pix-instructions", () => HttpResponse.json({ pixKey: "pix@alfa.test", contact: null, totalCents: 8000, unit: "Centro", charges: [] })));
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pix na Chave com Comprovante" }));
    expect(await dialog.findByText("pix@alfa.test")).toBeInTheDocument();
  });

  it("carregando, erro com Tentar de Novo, sem permissão, cobrança que deixou de estar aberta e não encontrada", async () => {
    let first = true;
    serveOptions(() => {
      if (!first) return HttpResponse.json(options());
      first = false;
      return new HttpResponse(null, { status: 500 });
    });
    const user = userEvent.setup();
    const { unmount } = view();
    expect(await screen.findByText("Carregando as opções de pagamento…")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await payButton()).toBeInTheDocument();
    unmount();
    for (const [status, text] of [[403, "Você Não Tem Acesso"], [409, "Esta Cobrança Não Está Mais em Aberto"], [404, "Cobrança não encontrada"], [422, "Estas Cobranças Não Podem Ser Pagas Juntas"]] as const) {
      serveOptions(fail(status, "X"));
      const v = view();
      expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
      v.unmount();
    }
  });

  it("o axe passa nos dois temas e no celular", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(dark);
      serveOptions(() => HttpResponse.json(options({ pendingBoleto: { dueOn: "2026-12-11", url: "https://boleto.test/1", outdated: false } })));
      const { unmount } = view();
      await payButton();
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
      unmount();
    }
  });
});
