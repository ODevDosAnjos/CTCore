import i18n from "@/i18n";
import { chargeName, classLabel, monthLabel, planDescription } from "./modalityDialogSummary";

const t = i18n.t.bind(i18n);

describe("textos das janelas de ação do aluno", () => {
  it("issue 954 CA8: turma com nome e número de alunos (sem o horário repetido entre parênteses) ou só o nome", () => {
    const schedule = [2, 4].map((weekday) => ({ weekday, startsAt: "07:00", endsAt: "08:00" }));
    expect(classLabel(t, { id: "k", name: "Jiu-Jitsu Adulto · Manhã", schedule, activeStudents: 18 })).toBe("Jiu-Jitsu Adulto · Manhã · 18 alunos");
    expect(classLabel(t, { id: "k", name: "No-Gi Adulto", schedule: [{ weekday: 6, startsAt: "10:00", endsAt: "11:00" }], activeStudents: 14 })).toBe("No-Gi Adulto · 14 alunos");
    expect(classLabel(t, { id: "k", name: "Turma Nova", activeStudents: 0 })).toBe("Turma Nova · 0 alunos"); // issue 1282: sem "0 aluno"
    expect(classLabel(t, { id: "k", name: "Turma Manhã" })).toBe("Turma Manhã");
  });

  it("descrição do plano: Nx por semana ou Livre", () => {
    expect(planDescription(t, { id: "p", name: "A", weeklyFrequency: 3 })).toBe("3x por semana");
    expect(planDescription(t, { id: "p", name: "A", weeklyFrequency: null })).toBe("Livre");
    expect(planDescription(t, { id: "p", name: "A" })).toBeUndefined();
  });

  it("mês no fuso da unidade: 31/10 às 23h em São Paulo ainda é outubro, mesmo já sendo novembro em UTC", () => {
    const now = new Date("2026-11-01T02:00:00Z");
    expect(monthLabel(t, 0, now)).toBe("out/2026");
    expect(monthLabel(t, 1, now)).toBe("nov/2026");
    expect(monthLabel(t, -1, now)).toBe("set/2026");
    expect(monthLabel(t, 2, new Date("2026-11-10T12:00:00Z"))).toBe("jan/2027");
    expect(monthLabel(t, -11, new Date("2026-11-10T12:00:00Z"))).toBe("dez/2025");
  });
});

describe("cobrança da janela Encerrar", () => {
  const now = new Date("2026-10-05T15:00:00Z");
  it("vencida há N dias ou vence dd/mm, no fuso da unidade", () => {
    expect(chargeName(t, "Muay Thai", { referenceMonth: "2026-09-01", dueOn: "2026-09-10" }, now)).toBe("Muay Thai · set/2026 · vencida há 25 dias");
    expect(chargeName(t, "Muay Thai", { referenceMonth: "2026-10-01", dueOn: "2026-10-10" }, now)).toBe("Muay Thai · out/2026 · vence 10/10");
    expect(chargeName(t, "Muay Thai", { referenceMonth: null, dueOn: "2026-10-04" }, now)).toBe("Muay Thai · 04/10/2026 · vencida há 1 dia");
  });
});
