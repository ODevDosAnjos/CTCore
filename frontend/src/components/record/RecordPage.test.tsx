import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { RecordPage } from "./RecordPage";
import { RecordField, RecordFields, RecordSection } from "./RecordSection";

// Modelo de Ficha (issue 893): uma ação visível, o resto no "⋯" com a destrutiva por último, abas por teclado e "Última alteração" no fim.
const tabs = [
  { id: "a", label: "Resumo", content: <p>Conteúdo A</p> },
  { id: "b", label: "Turmas", content: <p>Conteúdo B</p> },
  { id: "c", label: "Histórico", content: <p>Conteúdo C</p> },
];

function Ficha(props: Partial<React.ComponentProps<typeof RecordPage>>) {
  const [tab, setTab] = useState("a");
  return <RecordPage avatar={<span />} title="Ana Souza" tabsLabel="Abas" tabs={tabs} tab={tab} onTabChange={setTab} {...props} />;
}

describe("RecordPage", () => {
  it("CA2: a ação principal fica visível e as outras no menu 'Ações de <nome>', com a destrutiva por último", async () => {
    const onDanger = vi.fn();
    render(
      <Ficha
        primaryAction={<button type="button">Editar</button>}
        actions={[
          { key: "x", label: "Inativar", danger: true, onSelect: onDanger },
          { key: "y", label: "Reenviar convite", onSelect: () => undefined },
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Editar" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Inativar" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Ações de Ana Souza" }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Reenviar convite", "Inativar"]);
    await userEvent.click(items[1]);
    expect(onDanger).toHaveBeenCalledOnce();
  });

  it("issue 954 CA2: a destrutiva (prop própria) vem por último, em vermelho, depois das comuns", async () => {
    render(<Ficha actions={[{ key: "y", label: "Reenviar convite", onSelect: () => undefined }]} destructive={{ key: "x", label: "Inativar", onSelect: () => undefined }} />);
    await userEvent.click(screen.getByRole("button", { name: "Ações de Ana Souza" }));
    const items = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(items.map((i) => i.textContent)).toEqual(["Reenviar convite", "Inativar"]);
    expect(items[1].className).toContain("text-danger-foreground");
    expect(items[0].className).not.toContain("text-danger-foreground");
  });

  it("CA3, CA5: sem ação não há botão nem '⋯'; com uma só ação no menu o '⋯' aparece", () => {
    const { rerender } = render(<Ficha />);
    expect(screen.queryByRole("button", { name: /Ações de/ })).toBeNull();
    rerender(<Ficha actions={[{ key: "x", label: "Uma", onSelect: () => undefined }]} />);
    expect(screen.getByRole("button", { name: "Ações de Ana Souza" })).toBeInTheDocument();
  });

  it("abas por teclado: setas, Home e End; só o painel ativo aparece", async () => {
    render(<Ficha />);
    const first = screen.getByRole("tab", { name: "Resumo" });
    first.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Turmas" })).toHaveFocus();
    expect(screen.getByText("Conteúdo B")).toBeInTheDocument();
    expect(screen.queryByText("Conteúdo A")).toBeNull();
    await userEvent.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Histórico" })).toHaveFocus();
    await userEvent.keyboard("{Home}");
    expect(screen.getByRole("tab", { name: "Resumo" })).toHaveFocus();
  });

  it("CA9: 'Última alteração' é a última linha, depois do conteúdo; sem o dado (undefined) não aparece; nulo diz 'Ainda sem alterações'", () => {
    const { container, rerender } = render(<Ficha lastChange={{ at: "2026-03-10T15:00:00Z", by: "Bia Lima" }} />);
    const last = container.firstElementChild?.lastElementChild;
    expect(last?.textContent).toMatch(/^Última alteração em .* por Bia Lima$/);
    expect(container.textContent?.indexOf("Conteúdo A")).toBeLessThan(container.textContent?.indexOf("Última alteração") ?? 0);
    rerender(<Ficha lastChange={null} />);
    expect(screen.getByText("Ainda sem alterações")).toBeInTheDocument();
    rerender(<Ficha />);
    expect(screen.queryByText(/Última alteração|Ainda sem/)).toBeNull();
  });

  it("RecordSection: cartão com título h2 e campos em dl", () => {
    render(
      <RecordSection title="Contato">
        <RecordFields>
          <RecordField label="Celular">11 98888-7777</RecordField>
        </RecordFields>
      </RecordSection>,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Contato" })).toBeInTheDocument();
    expect(screen.getByText("Celular").tagName).toBe("DT");
  });
});
