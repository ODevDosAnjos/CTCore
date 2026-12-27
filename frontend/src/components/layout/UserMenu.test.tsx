import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { UserMenu } from "./UserMenu";

const setup = (onLogout?: () => void, switchLink?: boolean) =>
  render(
    <ThemeProvider>
      <MemoryRouter>
        <UserMenu name="Ana Souza" roleLabel="Coordenador" onLogout={onLogout} switchLink={switchLink} />
      </MemoryRouter>
    </ThemeProvider>,
  );

describe("UserMenu", () => {
  it("CA7: mostra nome e perfil; abre com Minha conta e Sair da conta e sair chama a ação", async () => {
    const user = userEvent.setup();
    const onLogout = vi.fn();
    setup(onLogout);
    const botao = screen.getByRole("button", { name: /Ana Souza/ });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("Coordenador")).toBeInTheDocument();
    await user.click(botao);
    expect(screen.getByRole("menuitem", { name: "Minha Conta" })).toHaveAttribute("href", "/conta");
    await user.click(screen.getByRole("menuitem", { name: "Sair da Conta" }));
    expect(onLogout).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("#763 CA6: com foto o avatar mostra a imagem; se ela falha, voltam as iniciais e avisa", () => {
    const onPhotoError = vi.fn();
    const menu = (url: string) => (
      <ThemeProvider>
        <MemoryRouter>
          <UserMenu name="Ana Souza" photoUrl={url} onPhotoError={onPhotoError} />
        </MemoryRouter>
      </ThemeProvider>
    );
    const { container, rerender } = render(menu("https://arquivos.test/a.png"));
    const img = container.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://arquivos.test/a.png");
    expect(screen.queryByText("AS")).not.toBeInTheDocument();
    fireEvent.error(img);
    expect(onPhotoError).toHaveBeenCalledTimes(1);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("AS")).toBeInTheDocument();
    rerender(menu("https://arquivos.test/b.png"));
    expect(container.querySelector("img")).toHaveAttribute("src", "https://arquivos.test/b.png");
  });

  it("CA7: Esc fecha e devolve o foco ao botão; clique fora fecha; sem onLogout não há Sair", async () => {
    const user = userEvent.setup();
    setup();
    const botao = screen.getByRole("button", { name: /Ana Souza/ });
    await user.click(botao);
    expect(screen.queryByRole("menuitem", { name: "Sair da Conta" })).toBeNull();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(botao).toHaveFocus();
    await user.click(botao);
    await user.click(document.body);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("issue 786 CA1: Tema alterna e o rótulo reflete o estado; sem Ajuda nem Novidades", async () => {
    const user = userEvent.setup();
    setup(() => {});
    await user.click(screen.getByRole("button", { name: /Ana Souza/ }));
    await user.click(screen.getByRole("menuitem", { name: "Usar Tema Escuro" }));
    expect(document.documentElement).toHaveClass("dark");
    expect(screen.getByRole("menuitem", { name: "Usar Tema Claro" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Ajuda|Novidades/ })).toBeNull();
  });

  it("issue 786 CA1: Trocar academia ou área só aparece com mais de um vínculo", async () => {
    const user = userEvent.setup();
    const { unmount } = setup(() => {}, false);
    await user.click(screen.getByRole("button", { name: /Ana Souza/ }));
    expect(screen.queryByRole("menuitem", { name: "Trocar Academia ou Área" })).toBeNull();
    unmount();
    setup(() => {}, true);
    await user.click(screen.getByRole("button", { name: /Ana Souza/ }));
    expect(screen.getByRole("menuitem", { name: "Trocar Academia ou Área" })).toBeInTheDocument();
  });

  it("RF-AJU-04: com newsLink há Novidades no menu; o ponto só aparece com nota não vista e tem nome acessível", async () => {
    const user = userEvent.setup();
    const menu = (props: { newsLink?: boolean; hasNews?: boolean }) => (
      <ThemeProvider>
        <MemoryRouter>
          <UserMenu name="Ana Souza" {...props} />
        </MemoryRouter>
      </ThemeProvider>
    );
    const { rerender } = render(menu({}));
    await user.click(screen.getByRole("button", { name: /Ana Souza/ }));
    expect(screen.queryByRole("menuitem", { name: "Novidades" })).toBeNull();
    rerender(menu({ hasNews: true }));
    expect(screen.queryByTestId("news-dot")).toBeNull();
    rerender(menu({ newsLink: true }));
    expect(screen.getByRole("menuitem", { name: "Novidades" })).toHaveAttribute("href", "/novidades");
    expect(screen.queryByTestId("news-dot")).toBeNull();
    rerender(menu({ newsLink: true, hasNews: true }));
    expect(screen.getByTestId("news-dot")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Há novidades/ })).toBeInTheDocument();
  });
});
