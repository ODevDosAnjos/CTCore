import { render as rtlRender, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Link, MemoryRouter } from "react-router";
import { currentLocation, LocationProbe } from "@/test/location";
import { ListPage } from "./ListPage";
import { PeriodFilter, shortcutRange } from "./PeriodFilter";
import { RowMenu } from "./RowMenu";
import { SelectionBar } from "./SelectionBar";
import type { Page, Query } from "./QueryPage";

// Modelo de Lista (RNF-51): estrutura única, filtros múltiplos no endereço, período, "⋯", rodapé fixo e barra de seleção.
const render = (ui: React.ReactElement, url = "/") =>
  rtlRender(
    <MemoryRouter initialEntries={[url]}>
      <LocationProbe />
      {ui}
    </MemoryRouter>,
  );

type Row = { id: string; nome: string };
const all: Row[] = Array.from({ length: 60 }, (_, i) => ({ id: String(i), nome: `Aluno ${i}` }));
const columns = [{ key: "nome", label: "Nome", sortable: true, render: (r: Row) => <Link to={`/a/${r.id}`}>{r.nome}</Link> }];
const pager = (q: Query): Promise<Page<Row>> => Promise.resolve({ rows: all.slice((q.pagina - 1) * q.tamanho, q.pagina * q.tamanho), total: all.length });
const sections = [{ key: "ageRangeId", label: "Faixa etária", options: [{ id: "a", name: "Adulto" }, { id: "m", name: "Master" }] }];

describe("ListPage", () => {
  it("CA1, CA9: tem busca, Filtros, Colunas, tabela em cartão com borda e o rodapé único de paginação", async () => {
    render(<ListPage columns={columns} fetchPage={pager} rowKey={(r) => r.id} sections={sections} searchPlaceholder="Nome" columnsMenu={<button type="button">Colunas</button>} onRowClick={() => undefined} />);
    await screen.findByText("Aluno 0");
    expect(screen.getByRole("searchbox", { name: "Buscar" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Filtros" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Colunas" })).toBeInTheDocument();
    const card = screen.getByRole("table").closest("div.rounded-card");
    expect(card).toHaveClass("border", "bg-card");
    expect(screen.getAllByRole("row")[1]).toHaveAttribute("data-clickable");
    expect(screen.getByRole("link", { name: "Aluno 0" })).toBeInTheDocument();
    expect(screen.getByText("1–25 de 60")).toBeInTheDocument();
    expect(screen.getByText("Por página")).toBeInTheDocument();
    // o rodapé é fixo (sticky) no fim da área central
    expect(screen.getByRole("navigation", { name: "Resultados" }).parentElement).toHaveClass("sticky", "bottom-0");
  });

  it("CA2: escolher duas faixas grava ?ageRangeId=a,m, conta os filtros ativos e Limpar zera tudo", async () => {
    const fetchPage = vi.fn(pager);
    render(<ListPage columns={columns} fetchPage={fetchPage} rowKey={(r) => r.id} sections={sections} filterKeys={["ageRangeId"]} />);
    await screen.findByText("Aluno 0");
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Adulto" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Master" }));
    await waitFor(() => expect(currentLocation().search).toBe("?ageRangeId=a%2Cm"));
    expect(fetchPage).toHaveBeenLastCalledWith(expect.objectContaining({ filtros: { ageRangeId: "a,m" } }));
    expect(screen.getByRole("button", { name: "Filtros 1" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(currentLocation().search).toBe(""));
  });

  it("CA2: recarregar com o filtro no endereço marca as opções", async () => {
    render(<ListPage columns={columns} fetchPage={pager} rowKey={(r) => r.id} sections={sections} filterKeys={["ageRangeId"]} />, "/?ageRangeId=a,m");
    await screen.findByText("Aluno 0");
    await userEvent.click(screen.getByRole("button", { name: "Filtros 1" }));
    expect(screen.getByRole("checkbox", { name: "Adulto" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Master" })).toBeChecked();
  });

  it("CA8: trocar de página volta o contêiner da tabela ao topo e o rodapé continua à vista", async () => {
    render(<ListPage columns={columns} fetchPage={pager} rowKey={(r) => r.id} />);
    await screen.findByText("Aluno 0");
    const box = screen.getByRole("table").closest("div.rounded-card") as HTMLElement;
    box.scrollTop = 300;
    await userEvent.click(screen.getByRole("button", { name: "Próxima página" }));
    expect(box.scrollTop).toBe(0);
    await screen.findByText("Aluno 25");
    expect(screen.getByText("26–50 de 60")).toBeInTheDocument();
    expect(currentLocation().search).toBe("?pagina=2");
  });

  it("CA13: a seleção só existe quando ativada e a barra aparece só com linhas marcadas, sem ações", async () => {
    const { unmount } = render(<ListPage columns={columns} fetchPage={pager} rowKey={(r) => r.id} />);
    await screen.findByText("Aluno 0");
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    unmount();
    render(<ListPage columns={columns} fetchPage={pager} rowKey={(r) => r.id} selectable />);
    await screen.findByText("Aluno 0");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("checkbox", { name: "Selecionar linha" })[0]);
    expect(screen.getByRole("status")).toHaveTextContent("1 selecionado");
    expect(within(screen.getByRole("status")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("SelectionBar sem linhas não existe", () => {
    const { container } = rtlRender(<SelectionBar count={0} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("PeriodFilter", () => {
  const now = () => new Date("2026-10-15T15:00:00Z");

  it("CA4: os atalhos valem um dia (Hoje, Ontem) ou hoje menos N-1 dias até hoje", () => {
    expect(shortcutRange("today", "2026-10-15")).toEqual(["2026-10-15", "2026-10-15"]);
    expect(shortcutRange("yesterday", "2026-10-15")).toEqual(["2026-10-14", "2026-10-14"]);
    expect(shortcutRange("d7", "2026-10-15")).toEqual(["2026-10-09", "2026-10-15"]);
    expect(shortcutRange("d15", "2026-10-15")).toEqual(["2026-10-01", "2026-10-15"]);
    expect(shortcutRange("d30", "2026-10-15")).toEqual(["2026-09-16", "2026-10-15"]);
  });

  it("CA4: '7 dias' entrega from e to com o relógio fixo; 'Escolher datas' abre os dois campos e recusa fim antes do início", async () => {
    const onChange = vi.fn();
    const { rerender } = rtlRender(<PeriodFilter from="" to="" onChange={onChange} now={now} />);
    await userEvent.click(screen.getByRole("button", { name: "7 dias" }));
    expect(onChange).toHaveBeenCalledWith("2026-10-09", "2026-10-15");
    await userEvent.click(screen.getByRole("button", { name: "Escolher datas" }));
    expect(screen.getByLabelText("Início")).toBeInTheDocument();
    expect(screen.getByLabelText("Fim")).toBeInTheDocument();
    rerender(<PeriodFilter from="2026-10-10" to="2026-10-01" onChange={onChange} now={now} />);
    expect(screen.getByRole("alert")).toHaveTextContent("O fim não pode ser antes do início.");
  });
});

describe("RowMenu", () => {
  it("CA6: com duas ações abre o menu com a destrutiva por último, em vermelho, e funciona pelo teclado", async () => {
    const edit = vi.fn();
    const cancel = vi.fn();
    render(
      <RowMenu
        label="Ações de Ana"
        actions={[
          { key: "cancel", label: "Cancelar", danger: true, onSelect: cancel },
          { key: "edit", label: "Editar", onSelect: edit },
        ]}
      />,
    );
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    const items = screen.getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Editar", "Cancelar"]);
    expect(items[1]).toHaveClass("text-danger-foreground");
    await userEvent.keyboard("{ArrowDown}{ArrowDown}");
    expect(items[0]).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(edit).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Ações de Ana" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("CA6: com uma ação só ela fica visível, sem menu", async () => {
    const edit = vi.fn();
    render(<RowMenu label="Ações" actions={[{ key: "edit", label: "Editar", onSelect: edit }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Editar" }));
    expect(edit).toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("CA6: com `always` a ação única fica no menu (Unidades e Modalidades) e a ação em breve aparece desabilitada", async () => {
    const del = vi.fn();
    render(<RowMenu always label="Ações de Tijuca" actions={[{ key: "del", label: "Desativar", danger: true, onSelect: del }]} />);
    await userEvent.click(screen.getByRole("button", { name: "Ações de Tijuca" }));
    expect(screen.getByRole("menuitem", { name: "Desativar" })).toHaveClass("text-danger-foreground");
    await userEvent.keyboard("{Escape}");
    render(
      <RowMenu
        label="Ações do aviso"
        actions={[
          { key: "edit", label: "Editar", soon: true, onSelect: del },
          { key: "cancel", label: "Cancelar", danger: true, onSelect: del },
        ]}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Ações do aviso" }));
    expect(screen.getByRole("menuitem", { name: "Editar" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Em breve")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitem", { name: "Editar" }));
    expect(del).not.toHaveBeenCalled();
  });
});
