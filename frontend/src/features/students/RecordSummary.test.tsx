import { render, screen } from "@testing-library/react";
import type { ChargeList } from "@/features/charges/types";
import { overdueSince, RecordSummary } from "./RecordSummary";
import type { StudentRecord } from "./types";

const charge = (id: string, dueOn: string, amountCents: number, status: string) => ({ id, dueOn, amountCents, status });
const list = (...items: ReturnType<typeof charge>[]) => ({ items }) as unknown as ChargeList;
const record = { name: "Ana", registeredUnit: { id: "u1", name: "Centro" }, ageRange: { id: "a", name: "Adulto" }, guardians: [], minor: false } as unknown as StudentRecord;

it("issue 954 CA6: atraso vira 'Em atraso desde <data mais antiga> · <soma>'; sem atraso vale o próximo vencimento", () => {
  const late = list(charge("1", "2026-11-05", 15000, "OVERDUE"), charge("2", "2026-12-05", 5000, "OVERDUE"), charge("3", "2026-12-20", 9000, "PENDING"));
  expect(overdueSince(late)).toEqual({ dueOn: "2026-11-05", cents: 20000 });
  expect(overdueSince(list(charge("3", "2026-12-20", 9000, "PENDING")))).toBeNull();
  const { unmount } = render(<RecordSummary record={record} charges={late} canCollect />);
  expect(screen.getByText(/Em atraso desde 05\/11\/2026 · R\$\s?200,00/)).toBeInTheDocument();
  expect(screen.queryByText("Próximo Vencimento")).toBeNull();
  expect(screen.queryByText("Unidade de Cadastro")).toBeNull();
  expect(screen.queryByText("Faixa Etária")).toBeNull();
  unmount();
  render(<RecordSummary record={record} charges={list(charge("3", "2026-12-20", 9000, "PENDING"))} canCollect />);
  expect(screen.getByText("Próximo Vencimento")).toBeInTheDocument();
  expect(screen.queryByText(/Em atraso desde/)).toBeNull();
});
