import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { MemoryRouter } from "react-router";
import { AppLayout, type NavGroup } from "./AppLayout";

const groups: NavGroup[] = [
  { id: "a", label: "Alunos", items: [{ id: "lista", label: "Lista", href: "/alunos" }] },
  { id: "f", label: "Financeiro", items: [{ id: "cob", label: "Cobranças", href: "/cobrancas" }] },
];

function setup(activeId = "cob", extra: Partial<React.ComponentProps<typeof AppLayout>> = {}) {
  return render(
    <ThemeProvider>
      <MemoryRouter>
        <AppLayout
          groups={groups}
          activeId={activeId}
          org="Alfa"
          roleLabel="Administrador"
          unit={(v) => <span data-testid={`unit-${v}`}>Tijuca</span>}
          bell={<button type="button">Sino</button>}
          userMenu={<button type="button">Conta</button>}
          {...extra}
        >
          <h1>Conteúdo</h1>
        </AppLayout>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("AppLayout", () => {
  it("CA1: item ativo com aria-current e grupo dele aberto; menu só no desktop", () => {
    setup();
    const nav = screen.getByRole("navigation", { name: "Menu Principal", hidden: true });
    expect(within(nav).getByRole("link", { name: "Cobranças", hidden: true })).toHaveAttribute("aria-current", "page");
    expect(within(nav).queryByRole("link", { name: "Lista", hidden: true })).not.toBeInTheDocument();
    expect(within(nav).getByRole("button", { name: "Financeiro", hidden: true })).toHaveAttribute("aria-expanded", "true");
    expect(nav.closest("aside")).toHaveClass("hidden", "md:block");
  });

  it("CA2: gaveta abre com foco dentro, Esc fecha e devolve o foco ao botão", async () => {
    const user = userEvent.setup();
    setup();
    const botao = screen.getByRole("button", { name: "Menu" });
    await user.click(botao);
    const gaveta = screen.getByRole("dialog", { name: "Menu" });
    expect(gaveta).toContainElement(document.activeElement as HTMLElement);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(botao).toHaveFocus();
  });

  it("CA7: o contêiner da transição fica dentro do main; menu e topo ficam fora", () => {
    setup();
    const fade = document.querySelector("[data-route-fade]") as HTMLElement;
    expect(screen.getByRole("main")).toContainElement(fade);
    expect(fade).toContainElement(screen.getByRole("heading", { name: "Conteúdo" }));
    expect(fade).not.toContainElement(screen.getByRole("navigation", { name: "Menu Principal", hidden: true }));
    expect(fade).not.toContainElement(screen.getByRole("button", { name: "Sino" }));
  });

  it("CA21: sem largura fixa em px; abas com alvo de 56 px", () => {
    setup();
    expect(screen.getByRole("button", { name: "Menu" })).toHaveClass("min-h-14");
    expect(document.body.innerHTML).not.toMatch(/\bw-\[\d+px\]/);
  });

  it("CA14: o link de pular leva o foco ao main", async () => {
    const user = userEvent.setup();
    setup();
    await user.tab();
    expect(screen.getByRole("link", { name: "Ir para o Conteúdo" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("CA6 (issue 786, 891): topbar só com trilha, sino e conta: sem unidade, busca, ajuda nem tema", () => {
    setup();
    const header = screen.getByRole("banner");
    const trilha = screen.getByRole("navigation", { name: "Você Está em" });
    expect(within(trilha).getByText("Financeiro")).toBeInTheDocument();
    expect(within(trilha).getByText("Cobranças")).toHaveAttribute("aria-current", "page");
    const ordem = [trilha, screen.getByRole("button", { name: "Sino" }), screen.getByRole("button", { name: "Conta" })];
    ordem.forEach((el, i) => {
      if (i > 0) expect(ordem[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(header).toContainElement(el);
    });
    expect(header).toHaveClass("flex-nowrap");
    expect(within(header).queryByTestId(/^unit-/)).toBeNull();
    // 891: a unidade é do alto do menu lateral
    expect(within(screen.getByRole("complementary")).getByTestId("unit-side")).toBeInTheDocument();
    expect(within(header).queryByRole("button", { name: /Buscar|Ajuda|tema/i })).toBeNull();
    expect(within(header).queryByRole("button", { name: /Trocar/ })).toBeNull();
  });

  it("CA10: no celular a barra tem marca, título e sino, sem unidade nem lupa; voltar só fora do Início", () => {
    const fora = setup("lista");
    const header = screen.getByRole("banner");
    expect(within(header).queryByTestId(/^unit-/)).toBeNull();
    expect(within(header).getByText("Lista", { selector: "span.truncate" })).toBeInTheDocument();
    expect(within(header).getByRole("link", { name: "Voltar ao Início" })).toBeInTheDocument();
    fora.unmount();
    setup("home");
    expect(screen.queryByRole("link", { name: "Voltar ao Início" })).toBeNull();
  });

  it("CA10 (issue 788): com trilha, a seta do celular vai ao trecho anterior; sem trecho com link, à lista com a consulta", () => {
    const a = setup("lista", { trail: [{ label: "Ana", to: "/alunos/1?pagina=2" }, { label: "Editar Dados Pessoais" }], list: "/alunos?pagina=2" });
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Voltar" })).toHaveAttribute("href", "/alunos/1?pagina=2");
    a.unmount();
    const b = setup("lista", { trail: [{ label: "Ana" }], list: { pathname: "/alunos", search: "?pagina=2" } });
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Voltar" })).toHaveAttribute("href", "/alunos?pagina=2");
    b.unmount();
    setup("lista", { trail: [{ label: "Nova unidade" }] });
    expect(within(screen.getByRole("banner")).getByRole("link", { name: "Voltar" })).toHaveAttribute("href", "/alunos");
  });

  it("notice fica acima da barra do topo", () => {
    setup("cob", { notice: <p>Faixa</p> });
    const faixa = screen.getByText("Faixa");
    expect(faixa.compareDocumentPosition(screen.getByRole("banner")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
