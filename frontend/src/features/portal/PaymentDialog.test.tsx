import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PaymentDialog } from "./PaymentDialog";
import type { PaymentOptions } from "./usePortalPayment";

const options = (over: Partial<PaymentOptions> = {}): PaymentOptions => ({
  online: true,
  unit: { id: "u1", name: "Centro" },
  totalCents: 8000,
  methods: ["PIX", "CREDIT_CARD", "DEBIT_CARD"],
  charges: [
    { chargeId: "c1", studentId: "s1", studentName: "Filho Um", referenceLabel: "Judô · 10/2026", dueOn: "2026-10-10", amountCents: 5000 },
    { chargeId: "c2", studentId: "s2", studentName: "Filho Dois", referenceLabel: "Kimono", dueOn: "2026-10-20", amountCents: 3000 },
  ],
  ...over,
});
const serveOptions = (res: () => Response) => server.use(http.get("/api/v1/portal/payments/options", res));
const posts: unknown[] = [];
const servePay = (...replies: (() => Response)[]) => {
  let n = 0;
  server.use(
    http.post("/api/v1/portal/payments", async ({ request }) => {
      posts.push(await request.json());
      return replies[Math.min(n++, replies.length - 1)]();
    }),
  );
};
// Issue 99: no Pix, código e validade de 30 min (o relógio é fixo em NOW nos testes do Pix); no cartão, nulos.
const NOW = new Date("2026-12-08T12:00:00Z");
const started =
  (method = "PIX", id = "x") =>
  () =>
    HttpResponse.json(
      { id, status: "CREATED", method, amountCents: 8000, pixCode: method === "PIX" ? `SIMULADOR-PIX-${id}` : null, expiresAt: method === "PIX" ? "2026-12-08T12:30:00Z" : null },
      { status: 201 },
    );
const fail = (status: number, code: string) => () => HttpResponse.json({ code, message: "x", changed: false, fields: [], traceId: "t" }, { status });
const view = (onChanged = vi.fn(), onClose = vi.fn()) =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <PaymentDialog chargeIds={["c1", "c2"]} showStudent onClose={onClose} onChanged={onChanged} />
      </ToastProvider>
    </ThemeProvider>,
  );

// RF-PAG-02 (issue 98): janela "Pagar".
describe("PaymentDialog (RF-PAG-02)", () => {
  beforeEach(() => {
    posts.length = 0;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("CA10: cobranças com o nome de cada filho, total único, meios ligados com Pix escolhido, quem processa e o botão com o valor; sem taxa, boleto nem WhatsApp", async () => {
    serveOptions(() => HttpResponse.json(options()));
    const user = userEvent.setup();
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    const list = within(await dialog.findByRole("list", { name: "Cobranças Deste Pagamento" }));
    expect(list.getByText(/Judô · 10\/2026 · Filho Um/)).toBeInTheDocument();
    expect(list.getByText(/Kimono · Filho Dois/)).toBeInTheDocument();
    expect(dialog.getByText("Total a pagar")).toBeInTheDocument();
    expect(dialog.getByText(/^R\$\s80,00$/)).toBeInTheDocument();
    expect(dialog.getByRole("radio", { name: "Pix" })).toBeChecked();
    expect(dialog.getAllByRole("radio")).toHaveLength(3);
    expect(dialog.getByText("Pagamento processado pelo Mercado Pago")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Cancelar" })).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: /^Gerar Pix de R\$\s80,00$/ })).toBeInTheDocument();
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).not.toMatch(/taxa|boleto|débito automático|whatsapp/i);
    await user.click(dialog.getByRole("radio", { name: "Cartão de crédito" }));
    expect(dialog.getByRole("button", { name: /^Pagar R\$\s80,00 no cartão$/ })).toBeInTheDocument();
  });

  it("CA3, CA10: só os meios que vieram; sem Pix, o primeiro vem escolhido", async () => {
    serveOptions(() => HttpResponse.json(options({ methods: ["CREDIT_CARD"] })));
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    expect(await dialog.findByRole("radio", { name: "Cartão de crédito" })).toBeChecked();
    expect(dialog.queryByRole("radio", { name: "Pix" })).toBeNull();
    expect(dialog.queryByRole("radio", { name: "Cartão de débito" })).toBeNull();
  });

  it("CA11 (issue 98), CA7 (issue 99): confirmar envia o id da janela, as cobranças e o meio; o botão fica ocupado e a janela passa ao passo do Pix", async () => {
    serveOptions(() => HttpResponse.json(options()));
    let release: () => void = () => {};
    server.use(
      http.post("/api/v1/portal/payments", async ({ request }) => {
        posts.push(await request.json());
        await new Promise<void>((r) => (release = r));
        return started()();
      }),
    );
    const onChanged = vi.fn();
    const user = userEvent.setup();
    view(onChanged);
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    await user.click(await dialog.findByRole("button", { name: /^Gerar Pix/ }));
    await waitFor(() => expect(dialog.getByRole("button", { name: /Gerar Pix/ })).toHaveAttribute("aria-busy", "true"));
    release();
    const pix = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    expect(pix.getByRole("textbox", { name: "Código Pix copia e cola" })).toHaveValue("SIMULADOR-PIX-x");
    expect(pix.getByRole("timer")).toHaveTextContent("Vale por 30:00");
    expect(pix.getByText(/^R\$\s80,00$/)).toBeInTheDocument();
    expect(posts).toEqual([{ id: expect.stringMatching(/^[0-9a-f-]{36}$/), chargeIds: ["c1", "c2"], method: "PIX" }]);
    expect(onChanged).toHaveBeenCalled();
  });

  it("CA11 (issue 98): no cartão a janela passa a Pagamento Iniciado (o formulário do cartão é da issue 100)", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(started("CREDIT_CARD"));
    const user = userEvent.setup();
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    await user.click(await dialog.findByRole("radio", { name: "Cartão de crédito" }));
    await user.click(dialog.getByRole("button", { name: /^Pagar R\$\s80,00 no cartão$/ }));
    expect(await dialog.findByText("Pagamento Iniciado")).toBeInTheDocument();
    expect(dialog.getByText(/^Cartão de crédito de R\$\s80,00\. A confirmação aparece aqui/)).toBeInTheDocument();
    expect(dialog.getAllByRole("button", { name: "Fechar" })).toHaveLength(2);
    expect(screen.queryByRole("dialog", { name: "Pagar com Pix" })).toBeNull();
  });

  it("CA8 (issue 99): Gerar novo envia outro id com as mesmas cobranças, fica ocupado até a resposta e mostra o código novo com Vale por 30:00", async () => {
    serveOptions(() => HttpResponse.json(options()));
    let release: () => void = () => {};
    let n = 0;
    server.use(
      http.post("/api/v1/portal/payments", async ({ request }) => {
        posts.push(await request.json());
        if (n++ === 0) return started("PIX", "x")();
        await new Promise<void>((r) => (release = r));
        return started("PIX", "y")();
      }),
    );
    const user = userEvent.setup();
    view();
    await user.click(await screen.findByRole("button", { name: /^Gerar Pix/ }));
    const pix = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    await user.click(pix.getByRole("button", { name: "Gerar novo" }));
    await waitFor(() => expect(pix.getByRole("button", { name: /Gerar novo/ })).toHaveAttribute("aria-busy", "true"));
    release();
    expect(await screen.findByDisplayValue("SIMULADOR-PIX-y")).toBeInTheDocument();
    expect(screen.getByRole("timer")).toHaveTextContent("Vale por 30:00");
    const [first, second] = posts as { id: string; chargeIds: string[]; method: string }[];
    expect(second).toEqual({ id: expect.stringMatching(/^[0-9a-f-]{36}$/), chargeIds: ["c1", "c2"], method: "PIX" });
    expect(second.id).not.toBe(first.id);
  });

  it("CA10 (issue 99): Pagar de outro jeito volta à escolha do meio e confirmar de novo usa outro id", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(started("PIX"), started("CREDIT_CARD", "z"));
    const user = userEvent.setup();
    view();
    await user.click(await screen.findByRole("button", { name: /^Gerar Pix/ }));
    const pix = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    await user.click(pix.getByRole("button", { name: "Pagar de outro jeito" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    await user.click(dialog.getByRole("radio", { name: "Cartão de crédito" }));
    await user.click(dialog.getByRole("button", { name: /^Pagar R\$\s80,00 no cartão$/ }));
    expect(await dialog.findByText("Pagamento Iniciado")).toBeInTheDocument();
    const [first, second] = posts as { id: string; method: string }[];
    expect(second.method).toBe("CREDIT_CARD");
    expect(second.id).not.toBe(first.id);
  });

  it("CA9 (issue 99): o Pix aprovado mostra Pagamento Confirmado e recarrega o Financeiro", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(started("PIX"));
    server.use(http.get("/api/v1/portal/payments/x", () => HttpResponse.json({ id: "x", status: "APPROVED", method: "PIX", amountCents: 8000, pixCode: "SIMULADOR-PIX-x", expiresAt: "2026-12-08T12:30:00Z" })));
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(NOW);
    const onChanged = vi.fn();
    const user = userEvent.setup();
    view(onChanged);
    await user.click(await screen.findByRole("button", { name: /^Gerar Pix/ }));
    await screen.findByRole("dialog", { name: "Pagar com Pix" });
    const calls = onChanged.mock.calls.length;
    act(() => vi.advanceTimersByTime(5_000));
    expect(await screen.findByText("Pagamento Confirmado")).toBeInTheDocument();
    expect(onChanged.mock.calls.length).toBe(calls + 1);
  });

  it("CA11: 503 e 422 mostram a mensagem sem fechar; tentar de novo usa o mesmo id", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(fail(503, "PAYMENT_UNAVAILABLE"), fail(422, "PAYMENT_METHOD_DISABLED"), started());
    const user = userEvent.setup();
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    await user.click(await dialog.findByRole("button", { name: /^Gerar Pix/ }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("O pagamento online está fora do ar. Tente de novo em alguns minutos.");
    await user.click(dialog.getByRole("button", { name: /^Gerar Pix/ }));
    expect(await dialog.findByText("Este meio de pagamento foi desligado pela unidade. Escolha outro.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /^Gerar Pix/ }));
    expect(await screen.findByRole("dialog", { name: "Pagar com Pix" })).toBeInTheDocument();
    expect(new Set(posts.map((p) => (p as { id: string }).id)).size).toBe(1);
  });

  it("CA11, CA14: 409 ao confirmar mostra que a cobrança não está mais em aberto e recarrega o Financeiro", async () => {
    serveOptions(() => HttpResponse.json(options()));
    servePay(fail(409, "CHARGE_NOT_PAYABLE"));
    const onChanged = vi.fn();
    const user = userEvent.setup();
    view(onChanged);
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar" }));
    await user.click(await dialog.findByRole("button", { name: /^Gerar Pix/ }));
    expect(await dialog.findByText("Esta Cobrança Não Está Mais em Aberto")).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalled();
    expect(dialog.queryByRole("button", { name: /^Gerar Pix/ })).toBeNull();
  });

  it("CA12: com o pagamento online fora abre a janela do Pix na chave de hoje", async () => {
    serveOptions(() => HttpResponse.json(options({ online: false, methods: [] })));
    server.use(http.get("/api/v1/portal/charges/pix-instructions", () => HttpResponse.json({ pixKey: "pix@alfa.test", contact: null, totalCents: 8000, unit: "Centro", charges: [] })));
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pix na Chave com Comprovante" }));
    expect(await dialog.findByText("pix@alfa.test")).toBeInTheDocument();
  });

  it("CA14: carregando, erro com Tentar de Novo, sem permissão, cobrança que deixou de estar aberta e não encontrada", async () => {
    let first = true;
    serveOptions(() => {
      if (!first) return HttpResponse.json(options());
      first = false;
      return HttpResponse.error();
    });
    const user = userEvent.setup();
    const { unmount } = view();
    expect(await screen.findByText("Carregando as opções de pagamento…")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Tentar de Novo" }));
    expect(await screen.findByRole("button", { name: /^Gerar Pix/ })).toBeInTheDocument();
    unmount();
    for (const [status, text] of [[403, "Você Não Tem Acesso"], [409, "Esta Cobrança Não Está Mais em Aberto"], [404, "Cobrança não encontrada"], [422, "Estas Cobranças Não Podem Ser Pagas Juntas"]] as const) {
      serveOptions(fail(status, "X"));
      const v = view();
      expect(await screen.findByText(text, { exact: false })).toBeInTheDocument();
      v.unmount();
    }
  });

  it("CA14: o axe passa nos dois temas e no celular a janela abre", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(dark);
      serveOptions(() => HttpResponse.json(options()));
      const { unmount } = view();
      await screen.findByRole("button", { name: /^Gerar Pix/ });
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
      unmount();
    }
  });
});
