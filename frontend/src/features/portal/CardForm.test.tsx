import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CardForm, cardErrors } from "./CardForm";

// 08/12/2026: o relógio fixo da validade.
const NOW = new Date("2026-12-08T12:00:00Z").getTime();
const valid = { number: "4242 4242 4242 4242", name: "Fulano de Teste", expiry: "12/26", cvc: "123" };

// RF-PAG-04, RN-PAG-08 (issue 100): o formulário do cartão valida no navegador e só entrega o código de uso único.
describe("CardForm (RF-PAG-04)", () => {
  it("CA7: número de 13 a 19 dígitos, nome, validade MM/AA não vencida pelo relógio e código de 3 ou 4 dígitos", () => {
    expect(cardErrors(valid, NOW)).toEqual({});
    expect(cardErrors({ ...valid, number: "4242424242424", cvc: "1234", expiry: "01/27" }, NOW)).toEqual({});
    expect(cardErrors({ ...valid, number: "424242424242" }, NOW)).toEqual({ number: "number" });
    expect(cardErrors({ ...valid, number: "42424242424242424242" }, NOW)).toEqual({ number: "number" });
    expect(cardErrors({ ...valid, number: "4242-4242-4242-4242" }, NOW)).toEqual({ number: "number" });
    expect(cardErrors({ ...valid, name: "  " }, NOW)).toEqual({ name: "name" });
    expect(cardErrors({ ...valid, expiry: "13/30" }, NOW)).toEqual({ expiry: "expiry" });
    expect(cardErrors({ ...valid, expiry: "1230" }, NOW)).toEqual({ expiry: "expiry" });
    expect(cardErrors({ ...valid, expiry: "11/26" }, NOW)).toEqual({ expiry: "expired" });
    expect(cardErrors({ ...valid, expiry: "12/25" }, NOW)).toEqual({ expiry: "expired" });
    expect(cardErrors({ ...valid, cvc: "12" }, NOW)).toEqual({ cvc: "cvc" });
    expect(cardErrors({ ...valid, cvc: "12345" }, NOW)).toEqual({ cvc: "cvc" });
  });

  it("CA7: com erro, a mensagem fica no campo, o foco vai ao primeiro erro e nada é entregue", async () => {
    const onToken = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <CardForm id="f" onToken={onToken} now={() => NOW} />
        <button type="submit" form="f">
          Enviar
        </button>
      </>,
    );
    await user.type(screen.getByRole("textbox", { name: /^Número do cartão/ }), "4242424242424242");
    await user.type(screen.getByRole("textbox", { name: /^Validade/ }), "11/26");
    await user.type(screen.getByRole("textbox", { name: /^Código de segurança/ }), "12");
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(screen.getByRole("textbox", { name: /^Nome impresso no cartão/ })).toHaveFocus();
    expect(screen.getByRole("textbox", { name: /^Nome impresso no cartão/ })).toHaveAccessibleDescription("Digite o nome impresso no cartão.");
    expect(screen.getByText("Este cartão está vencido.")).toBeInTheDocument();
    expect(screen.getByText("Digite 3 ou 4 números.")).toBeInTheDocument();
    expect(screen.queryByText("Digite de 13 a 19 números.")).toBeNull();
    expect(onToken).not.toHaveBeenCalled();
  });

  it("CA8: válido, entrega só o código de uso único com os 4 últimos dígitos; os campos pedem o preenchimento do cartão", async () => {
    const onToken = vi.fn();
    const user = userEvent.setup();
    render(
      <>
        <CardForm id="f" onToken={onToken} now={() => NOW} />
        <button type="submit" form="f">
          Enviar
        </button>
      </>,
    );
    const number = screen.getByRole("textbox", { name: /^Número do cartão/ });
    expect(number).toHaveAttribute("autocomplete", "cc-number");
    expect(number).toHaveAttribute("inputmode", "numeric");
    await user.type(number, valid.number);
    await user.type(screen.getByRole("textbox", { name: /^Nome impresso no cartão/ }), valid.name);
    await user.type(screen.getByRole("textbox", { name: /^Validade/ }), valid.expiry);
    await user.type(screen.getByRole("textbox", { name: /^Código de segurança/ }), valid.cvc);
    await user.click(screen.getByRole("button", { name: "Enviar" }));
    expect(onToken).toHaveBeenCalledTimes(1);
    const [{ token, last4 }] = onToken.mock.calls[0];
    expect(last4).toBe("4242");
    expect(token).toMatch(/^sim-card-4242-[0-9a-f-]{36}$/);
    expect(JSON.stringify(onToken.mock.calls)).not.toMatch(/4242 4242|4242424242424242|Fulano|12\/26/);
  });
});
