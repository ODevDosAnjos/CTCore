import { render, screen } from "@testing-library/react";
import { BellButton } from "./BellButton";

const state = { count: 0 };
vi.mock("@/features/units/UnitScopeProvider", () => ({ ALL: "all", useUnitScope: () => ({ selected: null }) }));
vi.mock("./useNotifications", () => ({ useUnreadCount: () => ({ count: state.count, forbidden: false, refresh: () => {}, setCount: () => {} }) }));
vi.mock("./NotificationPanel", () => ({ NotificationPanel: () => null }));

// #891 CA10 (defeito 8): o número do sino aparece inteiro e dentro da caixa do botão.
describe("BellButton contador", () => {
  it.each([[12, "12"], [120, "99+"]])("com %i não lidas mostra %s dentro do botão, sem sair da borda", (count, shown) => {
    state.count = count;
    render(<BellButton />);
    const badge = screen.getByTestId("bell-count");
    expect(badge).toHaveTextContent(new RegExp(`^${shown.replace("+", "\\+")}$`));
    expect(badge).toHaveClass("right-0", "top-0", "whitespace-nowrap");
    expect(badge.className).not.toMatch(/-top-|-right-/);
    expect(screen.getByRole("button", { name: new RegExp(shown.replace("+", "\\+")) })).toContainElement(badge);
  });

  it.each([[1, "Notificações, 1 não lida"], [2, "Notificações, 2 não lidas"], [120, "Notificações, 99+ não lidas"]])("#1200 CA11: com %i o nome do botão concorda", (count, name) => {
    state.count = count;
    render(<BellButton />);
    expect(screen.getByRole("button", { name })).toBeInTheDocument();
  });

  it("sem não lidas não há número", () => {
    state.count = 0;
    render(<BellButton />);
    expect(screen.queryByTestId("bell-count")).toBeNull();
  });
});
