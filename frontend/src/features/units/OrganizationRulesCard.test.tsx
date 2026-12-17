import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { vi } from "vitest";
import type { OrganizationRules } from "@/features/organization/useOrganization";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { OrganizationRulesCard, type RulesState, type RulesTab } from "./OrganizationRulesCard";

const rules = (r: Partial<OrganizationRules> = {}): OrganizationRules => ({
  deactivationDays: 30,
  formerStudentRetentionMonths: 12,
  trialRetentionMonths: 6,
  crossUnitTraining: "plan",
  notifyGraduation: true,
  ...r,
});
const ready = (r?: Partial<OrganizationRules>): RulesState => ({ status: "ready", view: { rules: rules(r) }, retry: () => undefined });

function show(tab: RulesTab, state: RulesState = ready(), coordinator = true) {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <OrganizationRulesCard tab={tab} unitId="u1" state={state} coordinator={coordinator} />
      </MemoryRouter>
    </ThemeProvider>,
  );
}
const card = () => screen.getByRole("region", { name: "Vale para todas as unidades" });
const change = () => within(card()).queryByRole("link", { name: "Alterar em Organização" });

describe("OrganizationRulesCard (RF-ORG-04, issue 635)", () => {
  it("CA1: Cobrança mostra o prazo para bloquear por atraso em dias", () => {
    show("payments");
    expect(screen.getByRole("heading", { name: "Vale para todas as unidades", level: 2 })).toBeInTheDocument();
    expect(within(card()).getByText("Prazo para Bloquear por Atraso")).toBeInTheDocument();
    expect(within(card()).getByText("30 dias")).toBeInTheDocument();
  });

  it("CA2: Divulgação mostra a guarda das experimentais em meses e o treino em outra unidade", () => {
    show("links");
    expect(within(card()).getByText("Guardar Aulas Experimentais sem Matrícula")).toBeInTheDocument();
    expect(within(card()).getByText("6 meses")).toBeInTheDocument();
    expect(within(card()).getByText("Treinar em Outra Unidade")).toBeInTheDocument();
    expect(within(card()).getByText("Depende do Plano")).toBeInTheDocument();
  });

  it.each([
    ["allowed", "Sim"],
    ["denied", "Não"],
  ] as const)("CA2: treinar em outra unidade %s mostra %s; um mês e um dia no singular", (value, text) => {
    show("links", ready({ crossUnitTraining: value, trialRetentionMonths: 1 }));
    expect(within(card()).getByText(text)).toBeInTheDocument();
    expect(within(card()).getByText("1 mês")).toBeInTheDocument();
  });

  it("CA3: Dados, Lembretes e Permissões do Professor terminam com o texto da regra da aba; a tabela de permissões é link para os dois perfis", () => {
    show("data");
    expect(within(card()).getByText("As modalidades e a graduação são da organização.")).toBeInTheDocument();
    cleanup();
    show("reminders");
    expect(within(card()).getByText(/Os textos dos lembretes são da organização/)).toBeInTheDocument();
    cleanup();
    for (const coordinator of [true, false]) {
      const { unmount } = show("teacher", ready(), coordinator);
      expect(screen.getByText(/A tabela de permissões dos perfis é fixa/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ver Tabela de Permissões" })).toHaveAttribute("href", "/configuracoes/unidades/u1/permissoes");
      expect(screen.queryByRole("link", { name: "Alterar em Organização" })).not.toBeInTheDocument();
      unmount();
    }
  });

  it.each([
    ["payments", "regras"],
    ["links", "regras"],
    ["reminders", "textos"],
    ["data", "modalidades"],
  ] as const)("CA5: o Coordenador vê Alterar em Organização na aba %s, para ?aba=%s", (tab, aba) => {
    show(tab);
    expect(change()).toHaveAttribute("href", `/configuracoes/organizacao?aba=${aba}`);
  });

  it.each(["data", "payments", "reminders", "links", "teacher"] as const)("CA6: o Administrador vê o cartão da aba %s sem Alterar em Organização", (tab) => {
    show(tab, ready(), false);
    expect(card()).toBeInTheDocument();
    expect(change()).not.toBeInTheDocument();
  });

  it("CA6: o Administrador vê os mesmos valores", () => {
    show("payments", ready(), false);
    expect(within(card()).getByText("30 dias")).toBeInTheDocument();
  });

  it("R4: carregando mostra o esqueleto com o texto para leitor de tela", () => {
    show("payments", { status: "loading", retry: () => undefined });
    expect(within(card()).getByText("Carregando…")).toBeInTheDocument();
  });

  it("CA7: erro mostra a mensagem e Tentar de novo, que chama a nova leitura", async () => {
    const retry = vi.fn();
    show("payments", { status: "error", retry });
    expect(within(card()).getByRole("alert")).toHaveTextContent("Não foi possível carregar as regras da organização.");
    await userEvent.setup().click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("CA8: leitura negada (403) não mostra o cartão", () => {
    const { container } = show("payments", { status: "forbidden", retry: () => undefined });
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: não tem violações no axe a 360 px no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = show("links");
    expect(await axeViolations(container)).toEqual([]);
  });
});
