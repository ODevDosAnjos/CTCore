import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { FilterMenu, type FilterSection, type QuickFilter } from "./FilterMenu";

const section = (key: string, label: string): FilterSection => ({ key, label, options: [{ id: "a", name: `${label} A`, count: 3 }, { id: "b", name: `${label} B` }] });
const quick = (over: Partial<QuickFilter> = {}): QuickFilter => ({
  label: "Situação",
  value: "",
  options: [
    { id: "ACTIVE", name: "Ativos", count: 7 },
    { id: "FORMER", name: "Ex-alunos" },
  ],
  onChange: vi.fn(),
  onClear: vi.fn(),
  ...over,
});
const base = { get: () => "", set: vi.fn(), clear: vi.fn() };

describe("FilterMenu (R2, R4)", () => {
  it("CA3: o filtro rápido é a primeira seção, de escolha única, com a contagem ao lado e sem número enquanto não há resposta", async () => {
    const q = quick();
    render(<FilterMenu sections={[section("x", "Faixa")]} quick={q} {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    const ativos = screen.getByRole("radio", { name: /Ativos/ });
    expect(ativos.closest("label")).toHaveTextContent("Ativos 7");
    expect(screen.getByRole("radio", { name: "Ex-alunos" }).closest("label")).toHaveTextContent(/^Ex-alunos$/);
    await userEvent.click(ativos);
    expect(q.onChange).toHaveBeenCalledWith("ACTIVE");
  });

  it("R2: clicar de novo na opção ligada a desliga", async () => {
    const q = quick({ value: "ACTIVE" });
    render(<FilterMenu sections={[]} quick={q} {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtros 1" }));
    await userEvent.click(screen.getByRole("radio", { name: /Ativos/ }));
    expect(q.onClear).toHaveBeenCalled();
  });

  it("CA6: com mais de três seções só a primeira abre; tocar abre e fecha (aria-expanded) e Esc devolve o foco ao botão", async () => {
    const sections = ["A", "B", "C"].map((l) => section(l.toLowerCase(), l));
    render(<FilterMenu sections={sections} quick={quick()} {...base} />);
    const trigger = screen.getByRole("button", { name: "Filtros" });
    await userEvent.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "Filtros" });
    const headers = within(dialog).getAllByRole("button", { expanded: true }).concat(within(dialog).getAllByRole("button", { expanded: false }));
    expect(within(dialog).getByRole("button", { name: "Situação", expanded: true })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "A", expanded: false })).toBeInTheDocument();
    expect(headers).toHaveLength(4);
    expect(within(dialog).queryByRole("checkbox", { name: /A A/ })).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "A" }));
    expect(within(dialog).getByRole("checkbox", { name: /A A/ })).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "A" }));
    expect(within(dialog).queryByRole("checkbox", { name: /A A/ })).toBeNull();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("CA5: o painel abre para baixo, na borda direita do botão, com rolagem própria", async () => {
    render(<FilterMenu sections={[section("a", "A")]} {...base} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("dialog", { name: "Filtros" })).toHaveClass("sm:absolute", "sm:right-0", "sm:top-full", "overflow-y-auto", "sm:max-h-[calc(100vh-5rem)]");
  });

  it("R2: seção com poucas opções mostra a contagem de cada uma e vale a escolha múltipla", async () => {
    const set = vi.fn();
    render(<FilterMenu sections={[section("a", "Faixa")]} {...base} set={set} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtros" }));
    expect(screen.getByRole("checkbox", { name: /Faixa A/ }).closest("label")).toHaveTextContent("Faixa A 3");
    await userEvent.click(screen.getByRole("checkbox", { name: /Faixa A/ }));
    expect(set).toHaveBeenCalledWith("a", "a");
  });
});
