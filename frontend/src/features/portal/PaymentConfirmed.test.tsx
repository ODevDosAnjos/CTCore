import { render, screen, waitFor, within } from "@testing-library/react";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PaymentConfirmed } from "./PaymentConfirmed";
import type { PaymentStarted } from "./usePortalPayment";

const approved = (over: Partial<PaymentStarted> = {}): PaymentStarted => ({
  id: "a1",
  status: "APPROVED",
  method: "CREDIT_CARD",
  amountCents: 30000,
  result: "PAID",
  checkoutUrl: null,
  expiresAt: null,
  boleto: null,
  paidAt: "2026-12-08T12:05:00Z",
  timezone: "America/Manaus",
  receipts: [
    { chargeId: "c1", reference: "Jiu-Jitsu · dez/2026", number: 41, code: "RC41", suffix: "" },
    { chargeId: "c2", reference: "Muay Thai · dez/2026", number: 42, code: "RC42", suffix: "" },
  ],
  ...over,
});
const view = (started: PaymentStarted) =>
  render(
    <ThemeProvider>
      <PaymentConfirmed started={started} />
    </ThemeProvider>,
  );

// RF-PAG-06 (issue 102): "Pagamento confirmado".
describe("PaymentConfirmed (RF-PAG-06)", () => {
  it("CA9: valor, meio, data e hora no fuso recebido, as referências e um link de recibo por cobrança, sem taxa, WhatsApp, boleto nem débito automático", () => {
    view(approved());
    const box = within(screen.getByRole("status"));
    expect(box.getByText("Pagamento Confirmado")).toBeInTheDocument();
    expect(box.getByText("Valor").nextElementSibling?.textContent).toMatch(/^R\$\s300,00$/);
    expect(box.getByText("Meio").nextElementSibling).toHaveTextContent("Cartão de crédito");
    // 12:05 UTC é 08:05 em Manaus: o fuso vem da resposta (D5), não do padrão do front.
    expect(box.getByText("Data e hora").nextElementSibling).toHaveTextContent("08/12/2026 08h05");
    expect(box.getByText("Jiu-Jitsu · dez/2026")).toBeInTheDocument();
    expect(box.getByText("Muay Thai · dez/2026")).toBeInTheDocument();
    const links = box.getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["Baixar Recibo Nº 41", "Baixar Recibo Nº 42"]);
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/api/v1/portal/receipts/RC41/pdf", "/api/v1/portal/receipts/RC42/pdf"]);
    expect(links[0]).toHaveAttribute("target", "_blank");
    expect(document.body.textContent).not.toMatch(/taxa|whatsapp|boleto|débito automático/i);
  });

  it("CA9: sem recibos nem data, só valor e meio; o bloco dos recibos não aparece", () => {
    view(approved({ method: "PIX", paidAt: null, timezone: null, receipts: [] }));
    const box = within(screen.getByRole("status"));
    expect(box.getByText("Meio").nextElementSibling).toHaveTextContent("Pix");
    expect(box.queryByText("Data e hora")).toBeNull();
    expect(box.queryByText("Referência")).toBeNull();
    expect(box.queryByText("Recibos")).toBeNull();
    expect(box.queryAllByRole("link")).toHaveLength(0);
  });

  it.each([
    ["sem baixa", { result: "UNDER_REVIEW", paidAt: null, receipts: [] }, "Pagamento Recebido, Sem Baixa", /não deu baixa sozinho na cobrança.+fale com ela antes de pagar de novo/, 0],
    ["parte sem baixa", { result: "UNDER_REVIEW" }, "Pagamento Recebido, Parte Sem Baixa", /uma parte dele não deu baixa.+recibo abaixo/, 2],
    ["devolvido", { result: "REFUNDED", status: "REFUNDED", paidAt: null, receipts: [] }, "Pagamento Devolvido", /foi devolvido/, 0],
  ] as [string, Partial<PaymentStarted>, string, RegExp, number][])("#1187 CA13: %s: título e texto próprios, sem dizer confirmado nem lista atualizada; axe nos dois temas", async (_, over, title, text, links) => {
    view(approved(over));
    const box = within(screen.getByRole("status"));
    expect(box.getByText(title)).toBeInTheDocument();
    expect(box.getByText(text)).toBeInTheDocument();
    expect(box.getByText("Valor").nextElementSibling?.textContent).toMatch(/^R\$\s300,00$/);
    expect(box.queryAllByRole("link")).toHaveLength(links);
    // A linha 15: o texto vale também depois de a academia fechar o caso, então não promete que ela "vai conferir".
    expect(document.body.textContent).not.toMatch(/confirmado|lista do financeiro|vai conferir/i);
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
    }
  });

  it("#1187 (linha 14): tentativa que não chegou a aprovada não mostra valor nem meio, que podem ser outros", () => {
    view(approved({ status: "EXPIRED", result: "UNDER_REVIEW", method: "PIX", paidAt: null, receipts: [] }));
    expect(screen.getByText("Pagamento Recebido, Sem Baixa")).toBeInTheDocument();
    expect(screen.queryByText("Valor")).toBeNull();
    expect(screen.queryByText("Meio")).toBeNull();
  });

  it("#1187 CA10: recibo depois de devolução em parte leva o sufixo", () => {
    view(approved({ receipts: [{ chargeId: "c1", reference: "Kimono", number: 153, code: "RC153A", suffix: "A" }] }));
    expect(screen.getByText("Pagamento Confirmado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Baixar Recibo Nº 153-A" })).toHaveAttribute("href", "/api/v1/portal/receipts/RC153A/pdf");
  });

  it("CA9: sem fuso na resposta usa o padrão; o axe passa nos dois temas e no celular", async () => {
    view(approved({ timezone: null }));
    expect(screen.getByText("Data e hora").nextElementSibling).toHaveTextContent("08/12/2026 09h05");
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      setDeviceNarrow(dark);
      await waitFor(async () => expect(await axeViolations(document.body)).toEqual([]));
    }
  });
});
