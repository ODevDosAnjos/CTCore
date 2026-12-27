import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { useEffect } from "react";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "@/App";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { formatValue } from "@/features/data-security/auditFields";
import i18n from "@/i18n";
import { queryClient } from "@/lib/queryClient";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDeviceNarrow, setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";

const LIST = "/configuracoes/dados-e-seguranca";
const record = (n: number) => `${LIST}/registros/00000000-0000-0000-0000-000000000a0${n}`;
const login = (email: string) =>
  fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "x" }) });

let address = "";
function Address() {
  const l = useLocation();
  useEffect(() => {
    address = l.pathname + l.search;
  });
  return null;
}
const open = (url: string) => {
  queryClient.clear();
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[url]}>
        <SessionProvider>
          <App />
          <Address />
        </SessionProvider>
      </MemoryRouter>
    </ThemeProvider>,
  );
};
const drawer = () => screen.findByRole("dialog");
const rows = (d: HTMLElement) => within(d).getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent));
const openButton = (d: HTMLElement) => within(d).queryByRole("button", { name: "Abrir o Item" });
const answer = (body: object) =>
  server.use(
    http.get("/api/v1/audit/:id", () =>
      HttpResponse.json({ id: "1", at: "2026-10-20T13:05:00Z", actorType: "SYSTEM", actorName: null, actorProfile: null, action: "student.updated", subject: null, unit: null, area: "STUDENTS", changes: [], reasonCode: null, reason: null, anonymized: false, target: null, ...body }),
    ),
  );

describe("Painel do registro de auditoria (RF-AUD-02)", () => {
  afterEach(() => setDevicePrefersDark(false));
  beforeEach(() => login("ana@exemplo.com"));

  it("CA2: a linha abre a gaveta e fechar volta à lista com os filtros", async () => {
    const user = userEvent.setup();
    open(`${LIST}?area=STUDENTS`);
    await user.click(await screen.findByRole("link", { name: "Dados Pessoais Alterados · Aluno Fictício" }));
    const d = await drawer();
    expect(address).toBe(`${record(1)}?area=STUDENTS`);
    await within(d).findByRole("table");
    expect(rows(d)).toEqual([
      ["Nome", "Aluno Antigo", "Aluno Fictício"],
      ["Telefone", "Informado", "Alterado"],
      ["Unidades", "Unidade Norte", "Unidade Centro, Unidade Norte"],
    ]);
    expect(d).toHaveTextContent("Ana (Coordenador)");
    expect(within(d).queryByText("Motivo")).toBeNull();
    await user.click(within(d).getByRole("button", { name: "Fechar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(address).toBe(`${LIST}?area=STUDENTS`);
  });

  it("CA4, CA5, CA6: motivo, valores formatados e Abrir o Item pelo endereço direto", async () => {
    const user = userEvent.setup();
    open(record(2));
    const d = await drawer();
    await within(d).findByRole("table");
    expect(rows(d)).toEqual([
      ["Situação", "Em Aberto", "Cancelado"],
      ["Valor", "R$ 180,00", "R$ 180,00"],
      ["Vencimento", i18n.t("format.empty"), "25/10/2026"],
    ]);
    expect(d).toHaveTextContent("Cobrança lançada em dobro");
    await user.click(openButton(d)!);
    expect(address).toBe("/cobrancas/00000000-0000-0000-0000-000000000501");
  });

  it("CA3, CA5: sem valores e sem item, não há tabela nem botão", async () => {
    open(record(3));
    const d = await drawer();
    expect(await within(d).findByText("Este registro não guarda valores.")).toBeInTheDocument();
    expect(openButton(d)).toBeNull();
  });

  it("CA5: sem permissão para a tela do item, sem botão", async () => {
    answer({ target: { type: "student", id: "1" } });
    server.use(http.get("/api/v1/permissions", () => HttpResponse.json({ permissions: { AUDIT: "READ", STUDENT_MANAGE: "NONE" } })));
    open(record(1));
    const d = await drawer();
    await within(d).findByText("Este registro não guarda valores.");
    expect(openButton(d)).toBeNull();
  });

  it("CA6: desconto da assinatura usa o `kind` do registro para formatar o valor", async () => {
    answer({
      changes: [
        { field: "kind", before: null, after: "FIXED" },
        { field: "value", before: null, after: 5000 },
      ],
    });
    open(record(1));
    const d = await drawer();
    await within(d).findByRole("table");
    expect(rows(d)).toContainEqual(["Valor", i18n.t("format.empty"), "R$ 50,00"]);
  });

  it("CA6: código desconhecido, percentual, booleano e horários viram texto", async () => {
    answer({
      changes: [
        { field: "type", before: "PERCENT", after: "AMOUNT" },
        { field: "value", before: 10, after: 500 },
        { field: "status", before: "NOVO_CODIGO", after: "ACTIVE" },
        { field: "campoNovo", before: false, after: true },
        { field: "schedule", before: null, after: ["1 19:00-20:00"] },
        { field: "modalityRowId", before: "x", after: "y" },
        { field: "target", before: "UNIT:Unidade Centro", after: "CLASS" },
        { field: "cycles", before: 3, after: "none" },
        { field: "method", before: "PIX_KEY", after: "image/png" },
        { field: "unpaidCharges", before: null, after: "ADJUST" },
        { field: "rules", before: null, after: { crossUnitTraining: "plan" } },
      ],
    });
    open(record(1));
    const d = await drawer();
    await within(d).findByRole("table");
    const empty = i18n.t("format.empty");
    expect(rows(d)).toEqual([
      ["Tipo", "Percentual", "Valor Fixo"],
      ["Situação", "Outro Valor", "Ativo"],
      ["Valor", "10%", "R$ 5,00"],
      ["Forma de Pagamento", "Pix na Chave", "Imagem PNG"],
      ["Horários", empty, "Seg 19h00-20h00"],
      ["Destinatários", "Unidade: Unidade Centro", "Turma"],
      ["Ciclos", "3", "Sem Prazo"],
      ["Cobranças em Aberto", empty, "Ajustar para o Valor Novo"],
      ["Regras", empty, "Treino entre Unidades: Depende do Plano"],
      ["Outro Campo", "Não", "Sim"],
    ]);
    // Nome igual a um código não é traduzido.
    expect(formatValue(i18n.t, i18n.exists, "name", "ACTIVE")).toBe("ACTIVE");
  });

  it("CA6: o registro da exportação tem rótulos e a área em texto", async () => {
    answer({
      action: "audit.exported",
      changes: [
        { field: "actorId", before: null, after: "Ana" },
        { field: "area", before: null, after: "FINANCIAL" },
        { field: "rows", before: null, after: 12 },
      ],
    });
    open(record(1));
    const d = await drawer();
    await within(d).findByRole("table");
    const empty = i18n.t("format.empty");
    expect(rows(d)).toEqual([
      ["Área", empty, "Financeiro"],
      ["Pessoa", empty, "Ana"],
      ["Registros", empty, "12"],
    ]);
  });

  it("CA6: a inativação do professor e a importação têm rótulos e o tipo em texto", async () => {
    answer({
      action: "teacher.deactivated",
      changes: [
        { field: "type", before: null, after: "OLD_DEBTS" },
        { field: "lessonsWithoutTeacher", before: null, after: 3 },
        { field: "managementEnded", before: null, after: ["Unidade Centro"] },
      ],
    });
    open(record(1));
    const d = await drawer();
    await within(d).findByRole("table");
    const empty = i18n.t("format.empty");
    expect(rows(d)).toEqual([
      ["Tipo", empty, "Dívidas Antigas"],
      ["Aulas sem Professor", empty, "3"],
      ["Gestão Encerrada nas Unidades", empty, "Unidade Centro"],
    ]);
  });

  it("CA8: aluno anonimizado explica e não mostra valores", async () => {
    open(record(4));
    const d = await drawer();
    expect(await within(d).findByText(/foram anonimizados/)).toBeInTheDocument();
    expect(within(d).queryByRole("table")).toBeNull();
  });

  it("CA7: o Administrador que abre registro de fora do alcance vê Registro Não Encontrado", async () => {
    await login("admin@exemplo.com");
    open(record(4));
    expect(await screen.findByText("Registro Não Encontrado")).toBeInTheDocument();
  });

  it("CA9: erro com Tentar de Novo e sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/audit/:id", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    const first = open(record(2));
    let d = await drawer();
    const retry = await within(d).findByRole("button", { name: "Tentar de Novo" }, { timeout: 5000 });
    server.resetHandlers();
    await user.click(retry);
    await within(d).findByRole("table");
    first.unmount();

    server.use(http.get("/api/v1/audit/:id", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    open(record(2));
    d = await drawer();
    expect(await within(d).findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: a 360 px o cartão abre a gaveta, que passa no axe no tema %s", async (_n, dark) => {
    const user = userEvent.setup();
    setDeviceNarrow(true, dark);
    window.innerWidth = 360;
    open(LIST);
    await user.click(await screen.findByRole("link", { name: "Cobrança Cancelada · Aluna Fictícia" }));
    const d = await drawer();
    await within(d).findByRole("table");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
