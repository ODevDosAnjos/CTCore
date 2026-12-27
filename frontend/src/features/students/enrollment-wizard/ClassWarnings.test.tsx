import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { axeViolations } from "@/test/axe";
import { setDevicePrefersDark } from "@/test/device";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ClassWarnings } from "./ClassWarnings";

const URL = "/api/v1/students/:id/enrollment/class-warnings";
const range = { id: "r1", name: "Juvenil", minAge: 13, maxAge: 17 };
const view = () =>
  render(
    <ThemeProvider>
      <ClassWarnings studentId="s1" classId="c1" />
    </ThemeProvider>,
  );

describe("avisos da turma (RF-MAT-02, #68)", () => {
  it("CA13 (item 659): mostra só o aviso de capacidade; a faixa etária não vira aviso (ela bloqueia na lista)", async () => {
    server.use(http.get(URL, () => HttpResponse.json({ studentAge: 10, ageRange: range, ageOutOfRange: true, capacity: 2, activeStudents: 2, overCapacity: true })));
    view();
    expect(await screen.findByText("Com esta matrícula, a turma fica com 3 de 2.")).toBeInTheDocument();
    expect(screen.queryByText(/fora da faixa etária/)).toBeNull();
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  it("aluno que ainda não existe: a lotação é a da própria turma escolhida", () => {
    render(<ClassWarnings classId="c1" klass={{ id: "c1", name: "Judô", activeStudents: 2, capacity: 2 }} />);
    expect(screen.getByText("Com esta matrícula, a turma fica com 3 de 2.")).toBeInTheDocument();
  });

  it("CA8: o simulado devolve o formato do contrato", async () => {
    await fetch("/api/v1/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "ana@exemplo.com", password: "segredo123" }) });
    const ok = await fetch("/api/v1/students/00000000-0000-0000-0000-000000000701/enrollment/class-warnings?classId=00000000-0000-0000-0000-000000000601");
    expect(Object.keys(await ok.json()).sort()).toEqual(["activeStudents", "ageOutOfRange", "ageRange", "capacity", "overCapacity", "studentAge"]);
    expect((await fetch("/api/v1/students/00000000-0000-0000-0000-000000000701/enrollment/class-warnings")).status).toBe(400);
  });

  it("CA5: sem o que avisar nada aparece", async () => {
    server.use(http.get(URL, () => HttpResponse.json({ studentAge: 15, ageRange: range, ageOutOfRange: false, capacity: 5, activeStudents: 1, overCapacity: false })));
    const { container } = view();
    await waitFor(() => expect(screen.queryByText(/Conferindo/)).toBeNull());
    expect(container).toBeEmptyDOMElement();
  });

  it("CA9: erro mostra Tentar de novo e a nova tentativa funciona", async () => {
    const user = userEvent.setup();
    server.use(http.get(URL, () => HttpResponse.json({ studentAge: 10, ageRange: range, ageOutOfRange: false, capacity: 1, activeStudents: 1, overCapacity: true })));
    server.use(http.get(URL, () => HttpResponse.json({}, { status: 500 }), { once: true }));
    view();
    await user.click(await screen.findByRole("button", { name: /^Tentar de Novo$/i }));
    expect(await screen.findByText(/a turma fica com/i)).toBeInTheDocument();
  });

  it("CA9: sem permissão mostra o estado padrão", async () => {
    server.use(http.get(URL, () => HttpResponse.json({}, { status: 403 })));
    view();
    expect(await screen.findByText("Você Não Tem Acesso")).toBeInTheDocument();
  });

  it.each([
    ["claro", false],
    ["escuro", true],
  ])("CA9: sem violações no axe no tema %s", async (_n, dark) => {
    setDevicePrefersDark(dark);
    server.use(http.get(URL, () => HttpResponse.json({ studentAge: 10, ageRange: range, ageOutOfRange: true, capacity: 2, activeStudents: 2, overCapacity: true })));
    const { container } = view();
    await screen.findByText(/a turma fica com/i);
    expect(await axeViolations(container)).toEqual([]);
  });
});
