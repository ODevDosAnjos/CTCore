import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { setDeviceNarrow } from "@/test/device";
import { RecentActivity } from "./RecentActivity";
import type { AccountActivityItem } from "./useAccount";

const ITEMS: AccountActivityItem[] = [
  { at: "2026-10-18T12:00:00Z", result: "SIGNED_IN", device: "Edge em macOS", city: "São Paulo", ip: "203.0.113" },
  { at: "2026-10-17T12:00:00Z", result: "WRONG_PASSWORD", device: "Firefox em Linux", city: null, ip: "2001:db8:abcd::/48" },
  { at: "2026-10-16T12:00:00Z", result: "WRONG_CODE", device: "Firefox em Linux", city: null, ip: null },
  { at: "2026-10-15T12:00:00Z", result: "LOCKED", device: "Opera em Android", city: null, ip: null },
  { at: "2026-10-14T12:00:00Z", result: "SESSION_REPLACED", device: "Aparelho desconhecido", city: null, ip: null },
];

function show(props: Partial<Parameters<typeof RecentActivity>[0]> = {}) {
  const handlers = { reload: vi.fn(), onNotMe: vi.fn() };
  render(<RecentActivity status="ready" items={ITEMS} {...handlers} {...props} />);
  return handlers;
}

describe("RecentActivity (RN-ACE-25)", () => {
  it("CA6: mostra os cinco resultados, data e hora, aparelho e local; sem cidade, 'Local Não Identificado'", () => {
    show();
    expect(screen.getByRole("heading", { name: "Atividade Recente" })).toBeInTheDocument();
    for (const label of ["Entrou", "Senha Errada", "Código de Duas Etapas Errado", "Conta Travada", "Sessão Encerrada por Outro Aparelho"])
      expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText("18/10/2026 09h00")).toBeInTheDocument();
    expect(screen.getByText("São Paulo · 203.0.113")).toBeInTheDocument();
    expect(screen.getByText("Local Não Identificado · 2001:db8:abcd::/48")).toBeInTheDocument();
    expect(screen.getAllByText("Local Não Identificado")).toHaveLength(3);
    expect(screen.getByText("Aparelho desconhecido")).toBeInTheDocument();
  });

  it("CA8: cada linha tem 'Não Fui Eu', com o aparelho e a hora no rótulo, e ele chama a troca de senha", async () => {
    const { onNotMe } = show();
    const buttons = screen.getAllByRole("button", { name: /^Não fui eu/ });
    expect(buttons).toHaveLength(ITEMS.length);
    await userEvent.click(screen.getByRole("button", { name: "Não fui eu: Opera em Android, 15/10/2026 09h00. Trocar a senha" }));
    expect(onNotMe).toHaveBeenCalledTimes(1);
  });

  it("CA9: vazio, carregando e erro com Tentar de novo", async () => {
    const { reload } = show({ items: [] });
    expect(screen.getByText("Nenhum acesso nos últimos 30 dias.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    render(<RecentActivity status="loading" items={[]} reload={reload} onNotMe={() => {}} />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    render(<RecentActivity status="error" items={[]} reload={reload} onNotMe={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar de Novo" }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("CA9: abaixo de 640 px as linhas viram cartões, sem tabela", () => {
    setDeviceNarrow(true);
    show();
    const list = screen.getByRole("list", { name: "Atividade Recente" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(ITEMS.length);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
