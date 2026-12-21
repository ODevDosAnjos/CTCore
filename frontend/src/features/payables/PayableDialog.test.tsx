import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { ToastProvider } from "@/components/ui/toast";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { PayableDialog } from "./PayableDialog";
import type { Payable } from "./types";

const onDone = vi.fn();
const onClose = vi.fn();
const existing = {
  id: "p1", unitId: "u1", unitName: "Tijuca", description: "Conta de energia", category: "ENERGY", categoryText: null, teacherId: null, teacherName: null,
  amountCents: null, referenceAmountCents: 42000, dueOn: "2026-12-20", status: "PAYABLE", kind: "VARIABLE", observation: null, recurrenceId: "r1", recurrenceActive: true, paidOn: null, method: null, createdBy: null,
} as Payable;

function setup(payable?: Payable) {
  onDone.mockClear();
  onClose.mockClear();
  server.use(http.get("/api/v1/teachers", () => HttpResponse.json({ items: [{ id: "t1", name: "Rui Lima" }], page: 1, size: 100, total: 1 })));
  return render(
    <ThemeProvider>
      <ToastProvider>
        <PayableDialog unitId="u1" payable={payable} onClose={onClose} onDone={onDone} />
      </ToastProvider>
    </ThemeProvider>,
  );
}

describe("PayableDialog (RN-CPG-01)", () => {
  it("lança uma conta fixa com todos os campos e manda o corpo do contrato", async () => {
    const user = userEvent.setup();
    const posted: unknown[] = [];
    server.use(http.post("/api/v1/payables", async ({ request }) => (posted.push(await request.json()), HttpResponse.json(existing, { status: 201 }))));
    setup();
    expect(screen.getByRole("dialog", { name: "Nova Conta a Pagar" })).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Descrição/), "Aluguel do tatame");
    await user.selectOptions(screen.getByLabelText(/^Categoria/), "RENT");
    await user.selectOptions(screen.getByLabelText(/^Tipo/), "FIXED");
    await user.type(screen.getByLabelText(/^Valor/), "150000");
    fireEvent.change(screen.getByLabelText(/Vencimento/), { target: { value: "2026-12-30" } });
    await user.click(screen.getByRole("button", { name: "Lançar conta" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(posted).toEqual([expect.objectContaining({ unitId: "u1", description: "Aluguel do tatame", category: "RENT", kind: "FIXED", amountCents: 150000, dueOn: "2026-12-30" })]);
  });

  it("vazio: mostra os erros nos campos e não chama o servidor", async () => {
    const user = userEvent.setup();
    let called = false;
    server.use(http.post("/api/v1/payables", () => ((called = true), HttpResponse.json(existing))));
    setup();
    await user.click(screen.getByRole("button", { name: "Lançar conta" }));
    expect(await screen.findByText("Informe a descrição, com 3 a 120 caracteres.")).toBeInTheDocument();
    expect(screen.getByText("Escolha a categoria.")).toBeInTheDocument();
    expect(screen.getByText("Informe a data de vencimento.")).toBeInTheDocument();
    expect(called).toBe(false);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("Outro pede o texto da categoria e Pagamento de Professor pede o professor", async () => {
    const user = userEvent.setup();
    setup();
    await user.selectOptions(screen.getByLabelText(/^Categoria/), "OTHER");
    expect(screen.getByLabelText(/Qual É a Categoria/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Categoria/), "TEACHER_PAY");
    expect(screen.queryByLabelText(/Qual É a Categoria/)).toBeNull();
    expect(await screen.findByRole("option", { name: "Rui Lima" })).toBeInTheDocument();
  });

  it("edição: tipo travado, conta variável sem valor não mostra o campo Valor e salva com PUT", async () => {
    const user = userEvent.setup();
    const put: unknown[] = [];
    server.use(http.put("/api/v1/payables/p1", async ({ request }) => (put.push(await request.json()), HttpResponse.json(existing))));
    setup(existing);
    expect(screen.getByRole("dialog", { name: "Editar Conta a Pagar" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Tipo/)).toBeDisabled();
    expect(screen.queryByLabelText(/^Valor/)).toBeNull();
    await user.clear(screen.getByLabelText(/Descrição/));
    await user.type(screen.getByLabelText(/Descrição/), "Energia do mês");
    await user.click(screen.getByRole("button", { name: "Salvar conta" }));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(put).toEqual([expect.objectContaining({ description: "Energia do mês" })]);
  });

  it("erro do servidor 422 com campos vai para o campo", async () => {
    const user = userEvent.setup();
    server.use(http.post("/api/v1/payables", () => HttpResponse.json({ code: "UNPROCESSABLE", message: "x", fields: [{ field: "description", message: "Descrição repetida." }] }, { status: 422 })));
    setup();
    await user.type(screen.getByLabelText(/Descrição/), "Aluguel");
    await user.selectOptions(screen.getByLabelText(/^Categoria/), "RENT");
    await user.selectOptions(screen.getByLabelText(/^Tipo/), "ONE_TIME");
    await user.type(screen.getByLabelText(/^Valor/), "1000");
    fireEvent.change(screen.getByLabelText(/Vencimento/), { target: { value: "2026-12-30" } });
    await user.click(screen.getByRole("button", { name: "Lançar conta" }));
    expect(await screen.findByText("Descrição repetida.")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    setup();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
