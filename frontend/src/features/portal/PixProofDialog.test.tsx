import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { ToastProvider } from "@/components/ui/toast";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ApiError } from "@/lib/api";
import { PixProofDialog } from "./PixProofDialog";
import { pixKeyType } from "./usePixProof";

// FormData e File do jsdom não passam pelo fetch do Node: o envio é trocado por um duplo simples e o resto (instruções, estados) usa o MSW.
const send = vi.hoisted(() => ({ calls: [] as unknown[][], reply: (): Promise<unknown> => Promise.resolve() }));
vi.mock("./usePixProof", async (original) => ({
  ...(await original<typeof import("./usePixProof")>()),
  sendProof: (...args: unknown[]) => {
    send.calls.push(args);
    return send.reply();
  },
}));

const instructions = { chargeId: "c1", pixKey: "pix@alfa.test", amountCents: 12000, dueOn: "2026-03-05", unit: "Centro" };
const pixGet = (res: () => Response) => server.use(http.get("/api/v1/portal/charges/c1/pix-instructions", res));
const view = (onClose = () => {}, onSent?: () => void) =>
  render(
    <ThemeProvider>
      <ToastProvider>
        <PixProofDialog chargeIds={["c1"]} onClose={onClose} onSent={onSent} />
      </ToastProvider>
    </ThemeProvider>,
  );
const png = () => new File(["x"], "comprovante.png", { type: "image/png" });

describe("PixProofDialog (RF-COB-05)", () => {
  beforeEach(() => {
    send.calls.length = 0;
    send.reply = () => Promise.resolve({ id: "p1", chargeId: "c1", status: "PENDING", sentAt: "2026-03-06T10:00:00Z" });
  });

  it("RN-PAG-17a: sem chave e com o contato da unidade, mostra o aviso, o telefone e o e-mail (sem WhatsApp, issue 98 CA12), sem formulário de comprovante", async () => {
    pixGet(() => HttpResponse.json({ ...instructions, pixKey: null, contact: { phone: "(21) 99999-0000", email: "contato@centro.example" } }));
    view();
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Pagamento Online Indisponível")).toBeInTheDocument();
    expect(dialog.getByText("Telefone: (21) 99999-0000")).toBeInTheDocument();
    expect(dialog.getByText("E-mail: contato@centro.example")).toBeInTheDocument();
    expect(dialog.queryByText(/WhatsApp/i)).toBeNull();
    expect(dialog.queryByText(/97000-1200/)).toBeNull();
    expect(dialog.queryByRole("button", { name: /^Enviar comprovante$/i })).toBeNull();
  });

  it("RN-PAG-01a: unidade sem pagamento online mostra a chave sem dizer que o pagamento está fora do ar", async () => {
    pixGet(() => HttpResponse.json({ ...instructions, onlineUsed: false }));
    view();
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("pix@alfa.test")).toBeInTheDocument();
    expect(dialog.queryByText(/fora do ar/)).toBeNull();
  });

  it("CA16: mostra a chave, o valor e a unidade, copia a chave e envia o arquivo; no sucesso avisa da conferência", async () => {
    pixGet(() => HttpResponse.json(instructions));
    const onSent = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();
    const write = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
    view(onClose, onSent);
    const dialog = within(await screen.findByRole("dialog", { name: /^Pix na Chave com Comprovante$/i }));
    expect(await dialog.findByText("pix@alfa.test")).toBeInTheDocument();
    expect(dialog.getByText(/120,00/)).toBeInTheDocument();
    expect(dialog.queryByText(/sem taxa/)).toBeNull();
    expect(dialog.getByText("O pagamento online está fora do ar. Pague na chave Pix e envie o comprovante.")).toBeInTheDocument();
    expect(dialog.getByText("Chave Pix (e-mail)")).toBeInTheDocument();
    expect(dialog.getByText("Titular: Centro")).toBeInTheDocument();
    expect(dialog.getByText("JPG, PNG ou PDF · até 5 MB")).toBeInTheDocument();
    expect(dialog.getByText(/As cobranças ficam em conferência até a academia confirmar/i)).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /^Copiar chave$/i }));
    expect(write).toHaveBeenCalledWith("pix@alfa.test");
    expect(await dialog.findByText("Chave copiada.")).toBeInTheDocument();
    const submit = dialog.getByRole("button", { name: /^Enviar comprovante$/i });
    expect(submit).toBeDisabled();
    await user.upload(dialog.getByLabelText(/Comprovante \(JPG/), png());
    await user.click(submit);
    expect(await screen.findByText("Comprovante enviado. A cobrança ficou em conferência.")).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    expect(send.calls).toEqual([[["c1"], expect.any(File)]]);
    expect(onSent).toHaveBeenCalledOnce();
  });

  it("CA16: o erro do servidor aparece no campo do arquivo e a janela segue aberta", async () => {
    pixGet(() => HttpResponse.json(instructions));
    send.reply = () => Promise.reject(new ApiError(422, "UNPROCESSABLE", [{ field: "file", message: "use JPG, PNG, WebP ou PDF" }]));
    const user = userEvent.setup();
    view();
    const dialog = within(await screen.findByRole("dialog", { name: /^Pix na Chave com Comprovante$/i }));
    await user.upload(await dialog.findByLabelText(/Comprovante \(JPG/, undefined, { timeout: 3000 }), png());
    await user.click(dialog.getByRole("button", { name: /^Enviar comprovante$/i }));
    expect(await dialog.findByText("use JPG, PNG, WebP ou PDF")).toBeInTheDocument();
    expect(dialog.getByLabelText(/Comprovante \(JPG/)).toBeInvalid();
  });

  it("CA16: unidade sem chave, cobrança que não está aberta, erro com nova tentativa e sem permissão", async () => {
    pixGet(() => HttpResponse.json({ code: "PIX_KEY_MISSING", message: "m", fields: [], traceId: "t" }, { status: 422 }));
    const first = view();
    expect(await screen.findByText("Esta academia não tem chave Pix cadastrada")).toBeInTheDocument();
    first.unmount();

    pixGet(() => HttpResponse.json({ code: "CHARGE_NOT_PAYABLE", message: "m", fields: [], traceId: "t" }, { status: 409 }));
    const second = view();
    expect(await screen.findByText("Esta cobrança não está aberta")).toBeInTheDocument();
    second.unmount();

    let calls = 0;
    pixGet(() => (calls++ === 0 ? HttpResponse.json({ code: "X", message: "m", fields: [], traceId: "t" }, { status: 500 }) : HttpResponse.json(instructions)));
    const user = userEvent.setup();
    const third = view();
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByText("pix@alfa.test")).toBeInTheDocument();
    third.unmount();

    pixGet(() => HttpResponse.json({ code: "FORBIDDEN", message: "m", fields: [], traceId: "t" }, { status: 403 }));
    view();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it("CA5 (#92): várias cobranças de unidades diferentes mostram que não podem ser pagas juntas", async () => {
    server.use(http.get("/api/v1/portal/charges/pix-instructions", () => HttpResponse.json({ code: "UNPROCESSABLE", message: "m", fields: [{ field: "ids", message: "mesma unidade" }], traceId: "t" }, { status: 422 })));
    render(
      <ThemeProvider>
        <ToastProvider>
          <PixProofDialog chargeIds={["c1", "c2"]} onClose={() => {}} />
        </ToastProvider>
      </ThemeProvider>,
    );
    expect(await screen.findByText("Estas cobranças não podem ser pagas juntas")).toBeInTheDocument();
  });

  it("CA16: carregando a chave mostra o estado de carregamento", async () => {
    pixGet(() => HttpResponse.json(instructions));
    view();
    expect(await screen.findByRole("status")).toHaveTextContent("Carregando");
    await waitFor(() => expect(screen.getByText("pix@alfa.test")).toBeInTheDocument());
  });

  it("CA7: no celular é página cheia com valor grande, copiar em ícone, Resumo e botão largo; Voltar fecha", async () => {
    setDeviceNarrow(true);
    try {
      pixGet(() => HttpResponse.json({ ...instructions, pixKey: "12.345.678/0001-09" }));
      const onClose = vi.fn();
      const user = userEvent.setup();
      render(
        <ThemeProvider>
          <ToastProvider>
            <PixProofDialog chargeIds={["c1"]} onClose={onClose} description="Muay Thai · out/2026 e Jiu-Jitsu · out/2026" />
          </ToastProvider>
        </ThemeProvider>,
      );
      const dialog = within(await screen.findByRole("dialog", { name: /^Pix na Chave da Academia$/i }));
      expect(await dialog.findByText("Chave Pix (CNPJ)")).toBeInTheDocument();
      expect(dialog.getByText("Muay Thai · out/2026 e Jiu-Jitsu · out/2026")).toBeInTheDocument();
      expect(dialog.getByText("Resumo")).toBeInTheDocument();
      expect(dialog.getByText("Enviar Foto ou PDF do Comprovante")).toBeInTheDocument();
      expect(dialog.getByRole("button", { name: /^Copiar chave$/i })).toHaveTextContent("");
      expect(dialog.queryByText(/fora do ar/)).not.toBeInTheDocument();
      expect(dialog.getByRole("button", { name: /^Enviar comprovante$/i })).toBeDisabled();
      await user.click(dialog.getByRole("button", { name: /^Voltar$/i }));
      expect(onClose).toHaveBeenCalled();
    } finally {
      setDevicePrefersDark(false);
    }
  });

  it("D5: o tipo da chave sai do formato", () => {
    expect(["12.345.678/0001-09", "123.456.789-09", "a@b.test", "(21) 97000-1200", "7c9e6679-7425-40de-944b-e07fc1f90ae7"].map(pixKeyType)).toEqual(["CNPJ", "CPF", "EMAIL", "PHONE", "RANDOM"]);
  });

  it("CA16: o axe não acusa violação nos dois temas", async () => {
    for (const dark of [false, true]) {
      setDevicePrefersDark(dark);
      pixGet(() => HttpResponse.json(instructions));
      const { baseElement, unmount } = view();
      await screen.findByText("pix@alfa.test");
      expect(await axeViolations(baseElement)).toEqual([]);
      unmount();
    }
  });
});
