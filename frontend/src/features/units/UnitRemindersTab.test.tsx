import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { UnitRemindersTab } from "./UnitRemindersTab";
import { renderTab, unitFixture } from "./unitTabKit";

const tab = UnitRemindersTab;
const days = ["3 dias antes do vencimento", "No Dia do Vencimento", "3 dias depois", "10 dias depois"];

describe("UnitRemindersTab (R5, RN-COB-17)", () => {
  it("#638 CA7: desligar mantém o dia na tela e no rascunho; mudar o dia desligado e religar guarda o novo, e o título acompanha", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab, unitFixture(), {}, {}, false);
    for (const name of days) expect(screen.getByRole("switch", { name })).toBeChecked();
    const before = screen.getByRole("switch", { name: /^3 dias antes do vencimento$/i });
    await user.click(before);
    expect(before).not.toBeChecked();
    expect(screen.getByLabelText("Dias Antes do Vencimento")).toHaveValue("3");
    expect(screen.getByLabelText("Dias Antes do Vencimento")).toBeEnabled();
    expect(draft().reminders.before).toEqual({ enabled: false, days: "3" });
    await user.clear(screen.getByLabelText("Dias Antes do Vencimento"));
    expect(screen.getByRole("switch", { name: /^Lembrete antes do vencimento$/i })).not.toBeChecked();
    await user.type(screen.getByLabelText("Dias Antes do Vencimento"), "1");
    await user.click(screen.getByRole("switch", { name: /^1 dia antes do vencimento$/i }));
    expect(draft().reminders.before).toEqual({ enabled: true, days: "1" });
  });

  it("CA6: os dias não passam do limite de cada lembrete", async () => {
    const user = userEvent.setup();
    renderTab(tab);
    const antes = screen.getByLabelText("Dias Antes do Vencimento");
    await user.clear(antes);
    await user.type(antes, "31");
    expect(antes).toHaveValue("3");
    const depois = screen.getByLabelText("Dias Depois no 1º Lembrete");
    await user.clear(depois);
    await user.type(depois, "61");
    expect(depois).toHaveValue("6");
  });

  it("#638 R2: são quatro linhas, com o dia guardado do desligado; o do dia do vencimento não tem campo de dia", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab, unitFixture({ reminders: { ...unitFixture().settings.reminders, afterFirst: { enabled: false, days: 5 } } }), {}, {}, false);
    expect(screen.getByRole("switch", { name: /^5 dias depois$/i })).not.toBeChecked();
    expect(screen.getByLabelText("Dias Depois no 1º Lembrete")).toHaveValue("5");
    expect(screen.getByLabelText("Dias Depois no 2º Lembrete")).toHaveValue("10");
    expect(screen.getAllByLabelText(/^Dias (Antes do Vencimento|Depois no)/)).toHaveLength(3);
    await user.click(screen.getByRole("switch", { name: /^No Dia do Vencimento$/i }));
    expect(draft().reminders.due).toEqual({ enabled: false });
  });

  it("#638 CA8: o problema do campo aparece ligado a ele", () => {
    renderTab(tab, unitFixture(), {}, { "reminders.afterSecond": "Use um dia diferente do 1º lembrete depois." });
    const field = screen.getByLabelText("Dias Depois no 2º Lembrete");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Use um dia diferente do 1º lembrete depois.");
  });

  it("#1275: sem bloqueio por atraso, não há aviso de bloqueio nem texto que fale nele", () => {
    renderTab(tab, unitFixture({ remindersEnabled: false }), {}, {}, false);
    expect(document.body).not.toHaveTextContent(/bloque/i);
    expect(screen.getByText("Lembretes automáticos desligados. O envio manual de lembretes continua funcionando.")).toBeInTheDocument();
    expect(screen.getByText("Tom mais direto")).toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { name: /^E-mail$/i })).toHaveLength(4);
  });

  it("CA12: sem Push (RNF-57), E-mail é o canal e o aviso de bloqueio é fixo", () => {
    renderTab(tab);
    expect(screen.queryByRole("switch", { name: /^Push$/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("checkbox", { name: /^E-mail$/i })).toHaveLength(3);
    expect(screen.getByText("5 Dias Antes do Bloqueio")).toBeInTheDocument();
    expect(screen.getByText("Sempre Ligado")).toBeInTheDocument();
    expect(screen.getByText("Fixo. Vai por e-mail.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Menores de Idade$/i)).toHaveValue("Vão para o responsável financeiro");
    expect(screen.getByLabelText(/^Menores de Idade$/i)).toHaveAttribute("readonly");
  });

  it("#1289: com o bloqueio por atraso, o segundo lembrete depois sai da lista e o texto diz por quê; com erro no dia dele, volta", () => {
    const why = "Com o bloqueio por atraso ligado, não há segundo lembrete depois do vencimento: no lugar dele vai o aviso de bloqueio.";
    const { unmount } = renderTab(tab);
    expect(screen.queryByRole("switch", { name: "10 dias depois" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Dias Depois no 2º Lembrete")).not.toBeInTheDocument();
    expect(screen.getByText(why)).toBeInTheDocument();
    unmount();
    renderTab(tab, unitFixture(), { "settings.reminders.afterSecond.days": "use um dia diferente do primeiro lembrete depois" });
    expect(screen.getByLabelText("Dias Depois no 2º Lembrete")).toHaveAccessibleDescription("use um dia diferente do primeiro lembrete depois");
  });

  it("#1289: antes acima de 10 dias diz que sai quando a mensalidade é criada; e os lembretes da mesma pessoa vão num e-mail só", async () => {
    const user = userEvent.setup();
    renderTab(tab);
    const note = "Sai 10 dias antes, quando a mensalidade é criada.";
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Dias Antes do Vencimento"));
    await user.type(screen.getByLabelText("Dias Antes do Vencimento"), "15");
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByText(/Os lembretes da mesma pessoa no mesmo dia vão num e-mail só\./)).toBeInTheDocument();
  });

  it("CA13: o horário é a hora cheia escolhida, de 0h a 23h", async () => {
    const user = userEvent.setup();
    const { draft } = renderTab(tab);
    const hour = screen.getByLabelText("Horário de Envio");
    expect(hour).toHaveValue("9");
    expect(screen.getAllByRole("option")).toHaveLength(24);
    await user.selectOptions(hour, "14");
    expect(draft().remindersHour).toBe(14);
  });

  it("CA13: com o interruptor geral desligado, os de dia e o horário ficam desabilitados e o texto aparece", async () => {
    const user = userEvent.setup();
    renderTab(tab, unitFixture(), {}, {}, false);
    expect(screen.getByRole("switch", { name: /^Enviar Lembretes Automáticos$/i })).toBeChecked();
    await user.click(screen.getByRole("switch", { name: /^Enviar Lembretes Automáticos$/i }));
    for (const name of days) expect(screen.getByRole("switch", { name })).toBeDisabled();
    for (const field of screen.getAllByLabelText(/^Dias (Antes do Vencimento|Depois no)/)) expect(field).toBeDisabled();
    expect(screen.getByLabelText("Horário de Envio")).toBeDisabled();
    expect(screen.getByText(/Lembretes automáticos desligados/)).toBeInTheDocument();
    await user.click(screen.getByRole("switch", { name: /^Enviar Lembretes Automáticos$/i }));
    expect(screen.getByLabelText("Horário de Envio")).toBeEnabled();
    expect(screen.queryByText(/Lembretes automáticos desligados/)).not.toBeInTheDocument();
  });

  it("CA14: o aviso de quando os lembretes param fica, sem o atalho Editar textos (passou para o cartão da organização)", () => {
    renderTab(tab);
    expect(screen.getByText(/Param quando a cobrança é paga/i)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Editar textos$/i })).not.toBeInTheDocument();
  });

  it("o erro do servidor nos lembretes aparece na aba e no campo do dia", () => {
    renderTab(tab, unitFixture(), { "settings.reminders": "obrigatório", "settings.reminders.before.days": "valores entre 1 e 30" });
    expect(screen.getByText("obrigatório")).toBeInTheDocument();
    expect(screen.getByLabelText("Dias Antes do Vencimento")).toHaveAccessibleDescription("valores entre 1 e 30");
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("não tem violações no axe a 360 px no tema %s, ligado ou desligado", async (_n, dark) => {
    const user = userEvent.setup();
    setDevicePrefersDark(dark);
    window.innerWidth = 360;
    const { container } = renderTab(tab);
    expect(await axeViolations(container)).toEqual([]);
    await user.click(screen.getByRole("switch", { name: /^Enviar Lembretes Automáticos$/i }));
    expect(await axeViolations(container)).toEqual([]);
  });
});
