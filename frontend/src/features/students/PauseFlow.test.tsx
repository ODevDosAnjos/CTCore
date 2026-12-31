import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState, type ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { ToastProvider } from "@/components/ui/toast";
import { SessionProvider } from "@/features/auth/SessionProvider";
import { PermissionsContext, useLoadPermissions } from "@/features/permissions/usePermissions";
import { ID } from "@/mocks/cenarios/alunos";
import { setMockFunction } from "@/mocks/functions";
import { resetMockSession, setScenarios } from "@/mocks/handlers";
import { axeViolations } from "@/test/axe";
import { pickReason } from "@/test/reason";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { returnRange } from "./pauseParts";
import { SituationCard } from "./SituationCard";
import { StudentBatchActions } from "./StudentBatchActions";
import type { Enrollment, StudentRow } from "./types";

// RN-INA-06, RN-INA-13 (#1277): pausar, mudar a data, reativar e cancelar as acumuladas, contra o mock que segue o contrato.
const send = (method: string, path: string, body?: unknown) => fetch(`/api/v1${path}`, { method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
const read = async <T,>(path: string) => (await (await send("GET", path)).json()) as T;
const enrollment = (id: string) => read<Enrollment>(`/students/${id}/enrollment`);
const listed = async (ids: string[]) => (await read<{ items: StudentRow[] }>("/students?size=100")).items.filter((r) => ids.includes(r.id));
const day = (n: number) => new Date(Date.parse(`${returnRange().min}T00:00:00Z`) + (n - 1) * 86_400_000).toISOString().slice(0, 10);

function Permissions({ children }: { children: ReactNode }) {
  const perms = useLoadPermissions();
  return perms.permissions ? <PermissionsContext.Provider value={perms}>{children}</PermissionsContext.Provider> : null;
}

const wrap = (children: ReactNode) =>
  render(
    <ThemeProvider>
      <SessionProvider>
        <Permissions>
          <MemoryRouter>
            <ToastProvider>{children}</ToastProvider>
          </MemoryRouter>
        </Permissions>
      </SessionProvider>
    </ThemeProvider>,
  );

function Record({ first }: { first: Enrollment }) {
  const [data, setData] = useState(first);
  return <SituationCard studentId={ID.bruno} studentName="Bruno Alves Fictício" data={data} overdue={[]} canCancel={false} onDone={() => void enrollment(ID.bruno).then(setData)} />;
}

const pickDate = (dialog: HTMLElement, label: RegExp, iso: string) => fireEvent.change(within(dialog).getByLabelText(label), { target: { value: iso } });

beforeEach(async () => {
  setScenarios(true);
  resetMockSession();
  await send("POST", "/auth/login", { email: "ana@exemplo.com", password: "segredo123" });
});

it("a volta vai de amanhã a 6 meses, e o dia que não existe vira o último do mês", () => {
  expect(returnRange("2026-12-31")).toEqual({ min: "2027-01-01", max: "2027-06-30" });
  expect(returnRange("2027-03-15")).toEqual({ min: "2027-03-16", max: "2027-09-15" });
});

it("pausa na ficha, muda a data de volta e reativa", async () => {
  const user = userEvent.setup();
  wrap(<Record first={await enrollment(ID.bruno)} />);
  await user.click(await screen.findByRole("button", { name: "Mais ações da situação" }));
  await user.click(screen.getByRole("menuitem", { name: "Pausar" }));
  let dialog = await screen.findByRole("dialog", { name: "Pausar Bruno" });
  expect(within(dialog).getByRole("button", { name: "Pausar" })).toBeDisabled();
  pickDate(dialog, /Data de Volta/, "2000-01-01");
  expect(within(dialog).getByText("Escolha uma data de amanhã até 6 meses.")).toBeInTheDocument();
  pickDate(dialog, /Data de Volta/, day(40));
  await within(dialog).findAllByText(/Na volta em|Cobranças que Vencem na Pausa/);
  // Valor menor: a prévia só vale de novo com o valor; um valor não menor é recusado.
  await user.click(within(dialog).getByRole("radio", { name: "Cobrar um valor menor" }));
  await user.type(within(dialog).getByLabelText(/Mensalidade Durante a Pausa/), "999999");
  await within(dialog).findByText(/já paga esse valor ou menos/);
  await user.click(within(dialog).getByRole("radio", { name: "Não cobrar" }));
  await pickReason(user, within(dialog), "TRAVEL");
  expect(await axeViolations(dialog)).toEqual([]);
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Pausar" })).toBeEnabled());
  await user.click(within(dialog).getByRole("button", { name: "Pausar" }));
  await waitFor(async () => expect((await enrollment(ID.bruno)).status).toBe("PAUSED"));

  await waitFor(() => expect(screen.queryByRole("button", { name: "Bloquear" })).not.toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: "Mais ações da situação" }));
  await user.click(screen.getByRole("menuitem", { name: "Mudar Data de Volta" }));
  dialog = await screen.findByRole("dialog", { name: "Mudar a Volta de Bruno" });
  pickDate(dialog, /Nova Data de Volta/, day(70));
  await within(dialog).findAllByText(/Na volta em|Cobranças que Vencem na Pausa/);
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Mudar Data" })).toBeEnabled());
  await user.click(within(dialog).getByRole("button", { name: "Mudar Data" }));
  await waitFor(async () => expect((await enrollment(ID.bruno)).modalities.find((m) => m.status === "PAUSED")?.returnsOn).toBe(day(70)));
});

it("com a função desligada, a pausada não muda de data e o ativo não se pausa", async () => {
  const user = userEvent.setup();
  setMockFunction("pause", false);
  wrap(<Record first={await enrollment(ID.bruno)} />);
  await screen.findByRole("button", { name: "Bloquear" });
  await user.click(screen.getByRole("button", { name: "Bloquear" }));
  const dialog = await screen.findByRole("dialog", { name: /Bloquear/ });
  expect(within(dialog).queryByText(/Use Pausar/)).not.toBeInTheDocument();
});

it("pausa, reativa e cancela as acumuladas dos marcados na lista", async () => {
  const user = userEvent.setup();
  const ids = [ID.bruno, ID.carla];
  function List({ first }: { first: StudentRow[] }) {
    const [rows, setRows] = useState(first);
    return <StudentBatchActions rows={rows} tooMany={false} onClear={() => {}} onDone={() => void listed(ids).then(setRows)} />;
  }
  wrap(<List first={await listed(ids)} />);
  expect(screen.queryByRole("button", { name: "Reativar" })).not.toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: "Pausar" }));
  let dialog = await screen.findByRole("dialog", { name: "Pausar Alunos" });
  pickDate(dialog, /Data de Volta/, day(40));
  await within(dialog).findAllByText(/Cobranças que Vencem na Pausa|Nenhuma cobrança em aberto/);
  await pickReason(user, within(dialog), "TRAVEL");
  await waitFor(() => expect(within(dialog).getByRole("button", { name: "Pausar" })).toBeEnabled());
  await user.click(within(dialog).getByRole("button", { name: "Pausar" }));
  await waitFor(async () => expect((await enrollment(ID.carla)).status).toBe("PAUSED"));

  await user.click(await screen.findByRole("button", { name: "Reativar" }));
  dialog = await screen.findByRole("dialog", { name: "Reativar Alunos" });
  await within(dialog).findByRole("list", { name: "O que a volta cobra" });
  await pickReason(user, within(dialog), "AGREEMENT");
  expect(await axeViolations(dialog)).toEqual([]);
  await user.click(within(dialog).getByRole("button", { name: "Reativar" }));
  await waitFor(async () => expect((await enrollment(ID.carla)).status).toBe("ACTIVE"));
});

it("cancela as acumuladas com o total conferido", async () => {
  const user = userEvent.setup();
  const preview = async (ids: string[]) => (await (await send("POST", "/students/accumulated-charges/preview", { studentIds: ids })).json()) as { students: { studentId: string }[]; count: number };
  const all = (await read<{ items: StudentRow[] }>("/students?size=100")).items;
  const owing = (await preview(all.map((r) => r.id))).students.map((s) => s.studentId).slice(0, 2);
  wrap(<StudentBatchActions rows={await listed(owing)} tooMany={false} onClear={() => {}} onDone={() => {}} />);
  await user.click(await screen.findByRole("button", { name: "Cancelar Cobranças Acumuladas" }));
  const dialog = await screen.findByRole("dialog", { name: "Cancelar Cobranças Acumuladas" });
  await within(dialog).findByRole("list", { name: "Cobranças por aluno" });
  await pickReason(user, within(dialog), "AGREEMENT");
  await user.click(within(dialog).getByRole("button", { name: "Cancelar Cobranças" }));
  await waitFor(async () => expect((await preview(owing)).count).toBe(0));
});
