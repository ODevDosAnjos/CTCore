import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PixPayment } from "./PixPayment";
import { PAYMENT_POLL_MS, type PaymentStarted } from "./usePortalPayment";

const NOW = new Date("2026-12-08T12:00:00Z");
const pix = (over: Partial<PaymentStarted> = {}): PaymentStarted => ({
  id: "a1",
  status: "CREATED",
  method: "PIX",
  amountCents: 8000,
  pixCode: "SIMULADOR-PIX-a1",
  expiresAt: "2026-12-08T12:30:00Z",
  paidAt: null,
  timezone: null,
  receipts: [],
  ...over,
});
let polls = 0;
const serveStatus = (...replies: (() => Response)[]) => {
  polls = 0;
  server.use(http.get("/api/v1/portal/payments/a1", () => replies[Math.min(polls++, replies.length - 1)]()));
};
const reply = (over: Partial<PaymentStarted> = {}) => () => HttpResponse.json(pix(over));
const view = (props: Partial<Parameters<typeof PixPayment>[0]> = {}) => {
  const handlers = { onRenew: vi.fn(), onOtherWay: vi.fn(), onClose: vi.fn(), onConfirmed: vi.fn() };
  const r = render(
    <ThemeProvider>
      <ToastProvider>
        <PixPayment started={pix()} renewing={false} {...handlers} {...props} />
      </ToastProvider>
    </ThemeProvider>,
  );
  return { ...r, ...handlers };
};
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));
// setInterval é falso (o waitFor do Testing Library depende dele); espera com setTimeout real até a consulta chegar ao servidor.
const polled = async (n: number) => {
  for (let i = 0; i < 50 && polls < n; i++) await act(() => new Promise((r) => setTimeout(r, 20)));
  expect(polls).toBe(n);
};

// RF-PAG-03, RN-PAG-06 (issue 99): passo "Pagar com Pix" da janela "Pagar", com relógio fixo.
describe("PixPayment (RF-PAG-03)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
    vi.setSystemTime(NOW);
    serveStatus(reply());
  });
  afterEach(() => vi.useRealTimers());

  it("CA7: total, QR Code com nome, código só de leitura, copiar com aviso, contador que anda, confirma sozinha e quem processa; sem taxa, boleto nem WhatsApp", async () => {
    const user = userEvent.setup();
    view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    expect(dialog.getByText("Total a pagar")).toBeInTheDocument();
    expect(dialog.getByText(/^R\$\s80,00$/)).toBeInTheDocument();
    expect(await dialog.findByAltText(/^QR Code do Pix de R\$\s80,00$/)).toHaveAttribute("src", expect.stringContaining("data:image/png"));
    const code = dialog.getByRole("textbox", { name: "Código Pix copia e cola" });
    expect(code).toHaveValue("SIMULADOR-PIX-a1");
    expect(code).toHaveAttribute("readonly");
    await user.click(dialog.getByRole("button", { name: "Copiar código" }));
    expect(await navigator.clipboard.readText()).toBe("SIMULADOR-PIX-a1");
    expect(await dialog.findByText("Código copiado")).toHaveAttribute("role", "status");
    expect(dialog.getByRole("timer")).toHaveTextContent("Vale por 30:00");
    tick(1000);
    expect(dialog.getByRole("timer")).toHaveTextContent("Vale por 29:59");
    expect(dialog.getByText("Esta tela confirma sozinha quando o pagamento chegar.")).toBeInTheDocument();
    expect(dialog.getByText("Pagamento processado pelo Mercado Pago")).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Pagar de outro jeito" })).toBeInTheDocument();
    expect(dialog.getByRole("button", { name: "Gerar novo" })).toBeInTheDocument();
    expect(screen.getByRole("dialog").textContent).not.toMatch(/taxa|boleto|débito automático|whatsapp/i);
  });

  it("CA8: o contador chega a 0: QR Code e código somem, Este Pix expirou é anunciado e Gerar novo vira o principal; a consulta para", async () => {
    const { onRenew } = view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    expect(dialog.getByRole("button", { name: "Gerar novo" })).not.toHaveClass("bg-primary");
    tick(30 * 60_000);
    expect(dialog.getByText("Este Pix expirou. Gere um novo para pagar.")).toHaveAttribute("role", "status");
    expect(dialog.queryByRole("img")).toBeNull();
    expect(dialog.queryByRole("textbox")).toBeNull();
    expect(dialog.queryByRole("timer")).toBeNull();
    const renew = dialog.getByRole("button", { name: "Gerar novo" });
    expect(renew).toHaveClass("bg-primary");
    const seen = polls;
    tick(3 * PAYMENT_POLL_MS);
    expect(polls).toBe(seen);
    renew.click();
    expect(onRenew).toHaveBeenCalledTimes(1);
  });

  it("CA8: a consulta devolve Expirada: o Pix expirou antes do contador; Gerar novo ocupado durante a resposta", async () => {
    serveStatus(reply({ status: "EXPIRED" }));
    const v = view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    tick(PAYMENT_POLL_MS);
    expect(await dialog.findByText("Este Pix expirou. Gere um novo para pagar.")).toBeInTheDocument();
    v.rerender(
      <ThemeProvider>
        <ToastProvider>
          <PixPayment started={pix()} renewing onRenew={v.onRenew} onOtherWay={v.onOtherWay} onClose={v.onClose} />
        </ToastProvider>
      </ThemeProvider>,
    );
    expect(dialog.getByRole("button", { name: /Gerar novo/ })).toHaveAttribute("aria-busy", "true");
  });

  it("CA9: consulta a cada 5 s; erro numa consulta não muda a tela; Aprovada mostra Pagamento Confirmado com data, hora e recibo, avisa o Financeiro uma vez e para de consultar", async () => {
    const receipts = [{ chargeId: "c1", reference: "Mensalidade · dez/2026", number: 12, code: "RC1", suffix: "" }];
    serveStatus(reply(), () => HttpResponse.json({ code: "X" }, { status: 500 }), reply({ status: "APPROVED", paidAt: "2026-12-08T12:05:00Z", timezone: "America/Sao_Paulo", receipts }));
    const { onConfirmed } = view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    tick(PAYMENT_POLL_MS - 1);
    expect(polls).toBe(0);
    tick(1);
    await polled(1);
    tick(PAYMENT_POLL_MS);
    await polled(2);
    expect(dialog.getByRole("timer")).toBeInTheDocument();
    tick(PAYMENT_POLL_MS);
    expect(await dialog.findByText("Pagamento Confirmado")).toBeInTheDocument();
    // Issue 102: o passo confirmado usa a situação consultada, com data, hora e recibo.
    expect(dialog.getByText("08/12/2026 09h05")).toBeInTheDocument();
    expect(dialog.getByRole("link", { name: "Baixar Recibo Nº 12" })).toHaveAttribute("href", "/api/v1/portal/receipts/RC1/pdf");
    expect(dialog.queryByRole("timer")).toBeNull();
    expect(dialog.getAllByRole("button", { name: "Fechar" })).toHaveLength(2);
    // o aviso de confirmado sai de um efeito, depois do texto; o waitFor não serve (setInterval falso e o efeito não muda o DOM):
    // espera com setTimeout real, como o polled, antes de contar
    for (let i = 0; i < 50 && onConfirmed.mock.calls.length === 0; i++) await act(() => new Promise((r) => setTimeout(r, 20)));
    expect(onConfirmed).toHaveBeenCalledTimes(1);
    tick(3 * PAYMENT_POLL_MS);
    expect(polls).toBe(3);
    expect(onConfirmed).toHaveBeenCalledTimes(1);
  });

  it("CA9: fechar a janela para a consulta", async () => {
    const { unmount } = view();
    await screen.findByRole("dialog", { name: "Pagar com Pix" });
    tick(PAYMENT_POLL_MS);
    await polled(1);
    unmount();
    tick(3 * PAYMENT_POLL_MS);
    expect(polls).toBe(1);
  });

  it("CA10: Recusada diz que nada foi cobrado, com Gerar novo; Pagar de outro jeito chama a volta", async () => {
    serveStatus(reply({ status: "REFUSED" }));
    const { onOtherWay } = view();
    const dialog = within(await screen.findByRole("dialog", { name: "Pagar com Pix" }));
    tick(PAYMENT_POLL_MS);
    expect(await dialog.findByText("O pagamento não foi aprovado. Nada foi cobrado.")).toHaveAttribute("role", "status");
    expect(dialog.getByRole("button", { name: "Gerar novo" })).toHaveClass("bg-primary");
    dialog.getByRole("button", { name: "Pagar de outro jeito" }).click();
    expect(onOtherWay).toHaveBeenCalledTimes(1);
  });

  it("CA7: o axe passa nos dois temas, no celular também", async () => {
    vi.useRealTimers();
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(dark);
      const { unmount } = view({ started: pix({ expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() }) });
      await screen.findByAltText(/QR Code do Pix/);
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
      unmount();
    }
  });
});
