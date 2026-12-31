import { render, screen } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { queryClient } from "@/lib/queryClient";
import { PaymentReturnNotice, ReturnNotice, type ReturnLine } from "./ReturnNotice";

// RN-INA-05 (#1276): o aviso de quem volta, antes de confirmar o pagamento.
const line = (over: Partial<ReturnLine> = {}): ReturnLine => ({
  modalityRowId: "m1", studentName: "João Fictício", modality: "Jiu-Jitsu", outcome: "CHARGED", fullMonth: false, days: 22, until: "2027-05-12", amountCents: 11733, dueOn: "2027-04-20", nextDueOn: "2027-05-12", ...over,
});
const url = "/api/v1/charges/return-preview";
const show = () =>
  render(
    <SessionProvider>
      <PaymentReturnNotice chargeIds={["c1", "c2"]} showStudent />
    </SessionProvider>,
  );

beforeEach(() => queryClient.clear());

describe("ReturnNotice", () => {
  it("pede a conta das cobranças marcadas e diz quem volta e o que nasce", async () => {
    let asked = "";
    server.use(http.get(url, ({ request }) => ((asked = new URL(request.url).searchParams.get("ids") ?? ""), HttpResponse.json({ returns: [line()] }))));
    show();
    expect(await screen.findByText("Jiu-Jitsu de João Fictício volta hoje. Nasce uma cobrança de R$ 117,33 pelos 22 dias até 12/05.")).toBeInTheDocument();
    expect(asked).toBe("c1,c2");
  });

  it("sem ninguém voltando não mostra nada; se não der para conferir, avisa sem impedir", async () => {
    server.use(http.get(url, () => HttpResponse.json({ returns: [] })));
    const empty = show();
    await new Promise((r) => setTimeout(r, 50));
    expect(empty.container).toBeEmptyDOMElement();
    empty.unmount();
    queryClient.clear();
    server.use(http.get(url, () => new HttpResponse(null, { status: 500 })));
    show();
    expect(await screen.findByText(/O pagamento pode ser registrado assim mesmo/)).toBeInTheDocument();
  });

  it("no portal a volta depende da confirmação; mês inteiro, já cobrada e sem cobrança", () => {
    render(
      <ReturnNotice
        moment="onPayment"
        returns={[line({ fullMonth: true, days: 0, amountCents: 16000 }), line({ modalityRowId: "m2", modality: "Judô", outcome: "COVERED" }), line({ modalityRowId: "m3", modality: "Boxe", outcome: "FREE" })]}
      />,
    );
    expect(screen.getByText("Com o pagamento confirmado, Jiu-Jitsu volta. Nasce a mensalidade de R$ 160,00, até 12/05.")).toBeInTheDocument();
    expect(screen.getByText("Com o pagamento confirmado, Judô volta. Já cobrada até 12/05: nada a cobrar.")).toBeInTheDocument();
    expect(screen.getByText("Com o pagamento confirmado, Boxe volta. Sem cobrança.")).toBeInTheDocument();
  });
});
