import { pickReason } from "@/test/reason";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { SessionProvider, type SessionView } from "@/features/auth/SessionProvider";
import { server } from "@/mocks/server";
import { enrollmentOf, modalityRow } from "@/features/students/enrollmentFixtures";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { GrantBenefitDialog, type GrantTarget } from "./GrantBenefitDialog";
import type { BenefitRow } from "./useBenefits";

const session: SessionView = {
  account: { id: "a", email: "x@x.com", name: "Carla Mendes" },
  links: [{ id: "l1", organizationId: "o", organizationName: "Alfa", role: "COORDINATOR", unitIds: [] }],
  activeLinkId: "l1",
  twoFactor: { enabled: false, required: false },
};
const fixed: GrantTarget = { studentId: "s1", studentName: "Davi Nogueira", modalityRowId: "m1", modalityName: "Jiu-Jitsu", unitName: "Tijuca" };
const current: BenefitRow = {
  id: "b0",
  student: { id: "s1", name: "Davi Nogueira" },
  unit: { id: "u1", name: "Tijuca" },
  modality: { id: "mod1", name: "Jiu-Jitsu" },
  plan: { id: "p1", name: "Kids 2x" },
  modalityRowId: "m1",
  type: "PERCENT",
  value: 50,
  reason: "FAMILY",
  reasonText: null,
  grantedBy: "Gestora",
  validUntil: "2099-12-31",
  status: "ACTIVE",
  monthlyValueCents: 7500,
  planValueCents: 15000,
  nextChargeMonth: "2026-11",
};
const previewOf = (over: Record<string, unknown> = {}) => ({
  plan: { id: "p1", name: "Kids 2x", valueCents: 15000 },
  current: null,
  newMonthlyValueCents: 4500,
  effectiveFrom: "2026-11",
  ...over,
});

let granted: unknown[];
const onDone = vi.fn();
const onClose = vi.fn();

function setup(preview: Record<string, unknown> = previewOf(), post?: () => Response, props: { fixed?: GrantTarget } = { fixed }) {
  granted = [];
  onDone.mockClear();
  onClose.mockClear();
  server.use(
    http.get("/api/v1/auth/session", () => HttpResponse.json(session)),
    http.post("/api/v1/benefits/preview", () => HttpResponse.json(preview)),
    http.post("/api/v1/benefits", async ({ request }) => {
      granted.push(await request.json());
      return post ? post() : HttpResponse.json(current, { status: 201 });
    }),
  );
  return render(
    <ThemeProvider>
      <SessionProvider>
        <ToastProvider>
          <GrantBenefitDialog {...props} onClose={onClose} onDone={onDone} />
        </ToastProvider>
      </SessionProvider>
    </ThemeProvider>,
  );
}

const fill = async (user: ReturnType<typeof userEvent.setup>, percent = "70") => {
  await user.type(await screen.findByLabelText("Percentual"), percent);
  await pickReason(user, screen, "OTHER", "Atleta da equipe");
};
const grant = () => screen.getByRole("button", { name: "Conceder benefício" });

describe("janela Conceder benefício (RF-BEN-02)", () => {
  it("campos e resumo, sem Decidido por, sem Desconto de professor, sem dicas de regra nem aviso de benefício alto; grava sem replaceExisting", async () => {
    const user = userEvent.setup();
    setup();
    const dialog = screen.getByRole("dialog", { name: "Conceder benefício em Jiu-Jitsu" });
    expect(within(dialog).getByText("Davi Nogueira")).toBeInTheDocument();
    expect(within(dialog).getByText("Tijuca")).toBeInTheDocument();
    expect(await within(dialog).findByText("Kids 2x · R$ 150,00")).toBeInTheDocument();
    expect(within(dialog).getByRole("radio", { name: /Bolsa/ })).toBeChecked();
    expect(within(dialog).queryByText("Percentual de 1 a 100%")).toBeNull();
    expect(within(dialog).queryByText("Nunca deixa abaixo de zero")).toBeNull();
    expect(within(dialog).getByText("%")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Lançado por/)).toBeNull();
    expect(within(dialog).queryByRole("combobox", { name: /Decidido por/ })).toBeNull();
    expect(within(dialog).queryByLabelText(/Desconto de professor/)).toBeNull();
    expect(within(dialog).getByRole("option", { name: "Professor da Academia" })).toBeInTheDocument();
    expect(grant()).toBeDisabled();
    await fill(user);
    expect(await screen.findByText("Plano: Kids 2x · R$ 150,00")).toBeInTheDocument();
    expect(screen.getByText("Benefício: bolsa de 70%")).toBeInTheDocument();
    expect(screen.getByText("Nova mensalidade: R$ 45,00")).toBeInTheDocument();
    expect(screen.getByText("Vale a partir de nov/2026; a cobrança de out/2026 já gerada não muda.")).toBeInTheDocument();
    expect(screen.queryByText(/Acima de 50%/)).toBeNull();
    await user.click(grant());
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(granted).toEqual([{ studentId: "s1", modalityRowId: "m1", type: "PERCENT", value: 70, reason: "OTHER", reasonText: "Atleta da equipe", validUntil: null }]);
    expect(onClose).toHaveBeenCalled();
  });

  it.each([["2026-10-31", true], ["2026-11-01", false]])("#1200 CA19: validade %s com a próxima mensalidade em nov/2026", async (validUntil, never) => {
    const user = userEvent.setup();
    setup();
    await fill(user);
    fireEvent.change(screen.getByLabelText("Validade"), { target: { value: validUntil } });
    const text = "Com esta validade, o benefício acaba antes da mensalidade de nov/2026, que sai pelo valor do plano. Nenhuma cobrança muda.";
    expect(await screen.findByText(never ? text : "Nova mensalidade: R$ 45,00")).toBeInTheDocument();
    if (never) {
      expect(screen.queryByText(/^Nova mensalidade/)).toBeNull();
      expect(screen.queryByText(/^Vale a partir de/)).toBeNull();
    } else expect(screen.queryByText(text)).toBeNull();
  });

  it("#918 CA3/CA5: o resumo existe desde a abertura, antes de escolher o aluno, e Cancelar tem contorno", () => {
    setup(previewOf(), undefined, {});
    expect(screen.getByText("Resumo").parentElement).toHaveTextContent("Escolha a modalidade e informe o valor para ver a nova mensalidade.");
    expect(screen.getByRole("button", { name: "Cancelar" })).toHaveClass("border");
  });

  it("#918 CA4: com o valor mudando, o resumo anterior fica até a prévia nova chegar, sem Carregando", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Kids 2x · R$ 150,00");
    await user.type(screen.getByLabelText("Percentual"), "7");
    await screen.findByText("Benefício: bolsa de 7%");
    server.use(http.post("/api/v1/benefits/preview", () => new Promise<never>(() => {})));
    await user.type(screen.getByLabelText("Percentual"), "0");
    expect(screen.getByText("Benefício: bolsa de 7%")).toBeInTheDocument();
    expect(screen.queryByText("Carregando")).toBeNull();
  });

  it("desconto em reais mostra o valor; 100% mostra a nota de mensalidade zero", async () => {
    const user = userEvent.setup();
    setup();
    await fill(user, "30");
    await screen.findByText("Benefício: bolsa de 30%");
    await user.click(screen.getByRole("radio", { name: /Desconto em reais/i }));
    await user.type(screen.getByLabelText("Valor"), "3000");
    expect(await screen.findByText("Benefício: desconto de R$ 30,00")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /Bolsa/ }));
    server.use(http.post("/api/v1/benefits/preview", () => HttpResponse.json(previewOf({ newMonthlyValueCents: 0 }))));
    await user.clear(screen.getByLabelText("Percentual"));
    await user.type(screen.getByLabelText("Percentual"), "100");
    expect(await screen.findByText("Esta modalidade não vai gerar mensalidade. O aluno segue Ativo.")).toBeInTheDocument();
  });

  it("#654 CA10: percentual não passa de 100; desconto mostra R$ 0,00 vazio e acusa valor acima do plano", async () => {
    const user = userEvent.setup();
    setup();
    await screen.findByText("Kids 2x · R$ 150,00");
    await user.type(screen.getByLabelText("Percentual"), "999");
    expect(screen.getByLabelText("Percentual")).toHaveValue("99");
    await user.click(screen.getByRole("radio", { name: /Desconto em reais/i }));
    const valor = screen.getByLabelText("Valor");
    expect(valor).toHaveValue("");
    expect(valor).toHaveAttribute("placeholder", "R$ 0,00");
    await user.paste("150,01");
    await user.tab();
    expect(await screen.findByText(/R\$ 150,00/)).toBeInTheDocument();
    await user.clear(valor);
    await user.type(valor, "15000");
    expect(valor).toHaveValue("R$ 150,00");
    expect(await screen.findByText("Benefício: desconto de R$ 150,00")).toBeInTheDocument();
  });

  it.each([["Bolsa"], ["Desconto em Reais"]])("#654 CA10: Integral em %s desabilita o valor, resume bolsa de 100% e mensalidade zero e envia PERCENT/100", async (tipo) => {
    const user = userEvent.setup();
    setup(previewOf({ newMonthlyValueCents: 0 }));
    await screen.findByText("Kids 2x · R$ 150,00");
    await user.click(screen.getByRole("radio", { name: new RegExp(tipo) }));
    await user.click(screen.getByRole("checkbox", { name: "Integral" }));
    expect(screen.getByLabelText(tipo === "Bolsa" ? "Percentual" : "Valor")).toBeDisabled();
    await pickReason(user, screen, "ATHLETE_SCHOLARSHIP");
    expect(await screen.findByText("Benefício: bolsa de 100%")).toBeInTheDocument();
    expect(screen.getByText("Nova mensalidade: R$ 0,00")).toBeInTheDocument();
    await user.click(grant());
    await waitFor(() => expect(granted).toHaveLength(1));
    expect(granted[0]).toMatchObject({ type: "PERCENT", value: 100 });
  });

  it("#654 CA9: com benefício na modalidade mostra o aviso e Editar o benefício atual; Conceder fica desabilitado; Editar troca pela janela de editar", async () => {
    const user = userEvent.setup();
    setup(previewOf({ current }));
    expect(await screen.findByText("Este aluno já tem um benefício em Jiu-Jitsu.")).toBeInTheDocument();
    expect(grant()).toBeDisabled();
    expect(screen.queryByRole("dialog", { name: "Substituir benefício?" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Editar o Benefício Atual" }));
    const edit = await screen.findByRole("dialog", { name: "Editar Benefício" });
    expect(screen.queryByRole("dialog", { name: /Conceder benefício/ })).toBeNull();
    expect(within(edit).getByLabelText("Percentual")).toHaveValue("50");
    expect(within(edit).getByRole("combobox", { name: /Motivo/ })).toHaveValue("FAMILY");
    expect(granted).toEqual([]);
  });

  it("409 mostra que o aluno já tem benefício e não fecha", async () => {
    const user = userEvent.setup();
    setup(previewOf(), () => HttpResponse.json({ code: "CONFLICT" }, { status: 409 }));
    await fill(user);
    await screen.findByText("Nova mensalidade: R$ 45,00");
    await user.click(grant());
    expect(await screen.findByText("Este aluno já tem um benefício nesta modalidade. Nada foi salvo.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("mostra o erro do servidor no campo e não fecha", async () => {
    const user = userEvent.setup();
    setup(previewOf(), () => HttpResponse.json({ code: "VALIDATION_ERROR", fields: [{ field: "reason", message: "motivo inválido" }] }, { status: 400 }));
    await fill(user);
    await screen.findByText("Nova mensalidade: R$ 45,00");
    await user.click(grant());
    expect(await screen.findByText("Motivo inválido.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("sem valor ou motivo o botão fica desabilitado; falha no resumo pede nova tentativa", async () => {
    const user = userEvent.setup();
    setup();
    expect(grant()).toBeDisabled();
    await screen.findByText("Kids 2x · R$ 150,00");
    server.use(http.post("/api/v1/benefits/preview", () => HttpResponse.json({ code: "INTERNAL_ERROR" }, { status: 500 })));
    await pickReason(user, screen, "OTHER", "Atleta");
    await user.type(screen.getByLabelText("Percentual"), "70");
    expect(await screen.findByRole("button", { name: "Tentar de Novo" })).toBeInTheDocument();
    expect(grant()).toBeDisabled();
  });

  it("#654 CA11: de /beneficios, cascata aluno → unidade → modalidade → plano; uma unidade só já vem escolhida", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students", () => HttpResponse.json({ items: [{ id: "s1", name: "Davi Nogueira" }, { id: "s2", name: "Beto Lima" }, { id: "s3", name: "Caio Reis" }], page: 1, size: 25, total: 3 })),
      http.get("/api/v1/students/s1/enrollment", () =>
        HttpResponse.json(
          enrollmentOf([
            modalityRow(),
            modalityRow({ id: "m3", modality: { id: "mod3", name: "Judô" }, plan: { id: "p3", name: "Plano Judô" } }),
            modalityRow({ id: "m4", unit: { id: "u2", name: "Norte" }, modality: { id: "mod4", name: "Boxe" } }),
            modalityRow({ id: "m2", canEdit: false }),
          ]),
        ),
      ),
      http.get("/api/v1/students/s2/enrollment", () => HttpResponse.json(enrollmentOf([modalityRow({ status: "ENDED" })]))),
      http.get("/api/v1/students/s3/enrollment", () => HttpResponse.json(enrollmentOf([modalityRow({ id: "m5", unit: { id: "u2", name: "Norte" } })]))),
    );
    setup(previewOf(), undefined, {});
    expect(screen.getByLabelText("Unidade")).toBeDisabled();
    expect(screen.getByLabelText("Modalidade")).toBeDisabled();
    await user.type(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)"), "da");
    await user.click(await screen.findByRole("button", { name: /Beto Lima/ }));
    expect(await screen.findByText(/Este aluno não tem modalidade ativa/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Trocar o aluno Beto Lima" }));
    await user.type(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)"), "da");
    await user.click(await screen.findByRole("button", { name: /Davi Nogueira/ }));
    const unit = screen.getByLabelText("Unidade");
    await waitFor(() => expect(unit).toBeEnabled());
    expect(within(unit).getAllByRole("option").map((o) => o.textContent).slice(1)).toEqual(["Centro", "Norte"]);
    expect(screen.getByLabelText("Modalidade")).toBeDisabled();
    await user.selectOptions(unit, "u1");
    const modality = screen.getByLabelText("Modalidade");
    expect(modality).toBeEnabled();
    expect(within(modality).getAllByRole("option").map((o) => o.textContent).slice(1)).toEqual(["Jiu-Jitsu", "Judô"]);
    await user.selectOptions(modality, "m1");
    expect(await screen.findByText("Kids 2x · R$ 150,00")).toBeInTheDocument();
    expect(screen.getByText("Plano")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Desconto de professor/)).toBeNull();
    await fill(user);
    expect(await screen.findByText("Nova mensalidade: R$ 45,00")).toBeInTheDocument();
    await user.click(grant());
    await waitFor(() => expect(granted[0]).toMatchObject({ studentId: "s1", modalityRowId: "m1" }));
  });

  it("#654 CA11 (D5): aluno com uma unidade e uma modalidade já vem com elas escolhidas", async () => {
    const user = userEvent.setup();
    server.use(
      http.get("/api/v1/students", () => HttpResponse.json({ items: [{ id: "s3", name: "Caio Reis" }], page: 1, size: 25, total: 1 })),
      http.get("/api/v1/students/s3/enrollment", () => HttpResponse.json(enrollmentOf([modalityRow({ id: "m5", unit: { id: "u2", name: "Norte" } })]))),
    );
    setup(previewOf(), undefined, {});
    await user.type(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)"), "ca");
    await user.click(await screen.findByRole("button", { name: /Caio Reis/ }));
    await waitFor(() => expect(screen.getByLabelText("Unidade")).toHaveValue("u2"));
    expect(screen.getByLabelText("Modalidade")).toHaveValue("m5");
    expect(await screen.findByText("Kids 2x · R$ 150,00")).toBeInTheDocument();
  });

  it("sem permissão na busca de alunos mostra o estado de sem permissão", async () => {
    const user = userEvent.setup();
    server.use(http.get("/api/v1/students", () => HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })));
    setup(previewOf(), undefined, {});
    await user.type(screen.getByLabelText("Buscar aluno pelo nome (mínimo 2 letras)"), "da");
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("a 360 px não tem violações no axe no tema %s (formulário e aviso de benefício atual)", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const view = setup();
    await fill(user);
    await screen.findByText("Nova mensalidade: R$ 45,00");
    expect(await axeViolations(document.body)).toEqual([]);
    view.unmount();
    setup(previewOf({ current }));
    await screen.findByText("Este aluno já tem um benefício em Jiu-Jitsu.");
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
