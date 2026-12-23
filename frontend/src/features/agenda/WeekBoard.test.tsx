import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { WeekBoard, cardName, type BoardItem, type BoardNoClass } from "./WeekBoard";

const item = (over: Partial<BoardItem>): BoardItem => ({ id: "a", date: "2026-11-09", startsAt: "07:00", endsAt: "08:00", name: "Jiu-Jitsu · Adulto · Ter e Qui 7h", teacher: "Ana Souza", color: "red", ...over });

function show(props: { items?: BoardItem[]; noClass?: BoardNoClass[]; width?: number; onSelect?: (d: string) => void; selected?: string } = {}) {
  window.innerWidth = props.width ?? 1280;
  return render(
    <MemoryRouter>
      <WeekBoard today="2026-11-11" selected={props.selected ?? "2026-11-11"} onSelect={props.onSelect ?? (() => {})} items={props.items ?? []} noClass={props.noClass ?? []} />
    </MemoryRouter>,
  );
}
const columns = () => screen.getAllByRole("region");

describe("WeekBoard (issue 908)", () => {
  afterEach(() => (window.innerWidth = 1024));

  it("CA1, CA2: sete colunas de domingo a sábado, hoje marcado e 'Sem aulas' na semana vazia", () => {
    show();
    expect(columns().map((c) => c.getAttribute("aria-label"))).toEqual(["Dom 08/11", "Seg 09/11", "Ter 10/11", "Qua 11/11", "Qui 12/11", "Sex 13/11", "Sáb 14/11"]);
    expect(columns()[3]).toHaveAttribute("aria-current", "date");
    expect(screen.getAllByText("Sem aulas")).toHaveLength(7);
  });

  it("CA1, CA4, CA5: ordem de horário, nome sem dias e horário, unidade só quando vem, cancelada riscada", () => {
    show({
      items: [
        item({ id: "b", startsAt: "19:00", endsAt: "20:30", name: "Seminário", unit: "Centro", cancelled: true }),
        item({}),
      ],
    });
    const [first, second] = within(columns()[1]).getAllByRole("listitem");
    expect(within(first).getByText("Jiu-Jitsu · Adulto")).toBeInTheDocument();
    expect(within(first).getByText("7h–8h")).toBeInTheDocument();
    expect(within(first).getByText("Ana Souza")).toBeInTheDocument();
    expect(within(first).queryByText("Centro")).toBeNull();
    expect(within(second).getByText("19h–20h30")).toBeInTheDocument();
    expect(within(second).getByText("Seminário")).toHaveClass("line-through");
    expect(within(second).getByText("Cancelada")).toBeInTheDocument();
    expect(within(second).getByText("Centro")).toBeInTheDocument();
  });

  it("CA3, CA6: a faixa de dia sem aula vem no topo; só a que tem destino é link; o cartão com destino é link não arrastável", () => {
    show({
      items: [item({ to: "/agenda/aulas/1" }), item({ id: "c", date: "2026-11-10" })],
      noClass: [
        { id: "n1", date: "2026-11-09", reason: "Reforma", to: "/agenda/recessos/1" },
        { id: "n2", date: "2026-11-10", reason: "Feriado local" },
      ],
    });
    expect(columns()[1].querySelector("h2")!.nextElementSibling).toHaveAttribute("data-no-class");
    expect(screen.getByRole("link", { name: "Abrir o recesso: Reforma" })).toHaveAttribute("href", "/agenda/recessos/1");
    expect(within(columns()[2]).queryByRole("link")).toBeNull();
    expect(within(columns()[2]).getByText("Feriado local")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Jiu-Jitsu/ })).toHaveAttribute("draggable", "false");
  });

  it("CA7, CA8: no celular um dia por vez, sete botões, hoje marcado, setas de semana e Hoje", async () => {
    const picked: string[] = [];
    const user = userEvent.setup();
    show({ width: 360, items: [item({ date: "2026-11-11" })], onSelect: (d) => picked.push(d) });
    expect(screen.getAllByRole("region")).toHaveLength(1);
    const days = within(screen.getByRole("group", { name: "Dia da Semana" })).getAllByRole("button");
    expect(days).toHaveLength(7);
    expect(days[3]).toHaveAttribute("aria-pressed", "true");
    expect(days[3]).toHaveAttribute("aria-current", "date");
    await user.click(days[5]);
    await user.click(screen.getByRole("button", { name: "Próxima Semana" }));
    await user.click(screen.getByRole("button", { name: "Semana Anterior" }));
    await user.click(screen.getByRole("button", { name: "Hoje" }));
    expect(picked).toEqual(["2026-11-13", "2026-11-18", "2026-11-04", "2026-11-11"]);
    expect(screen.queryByRole("button", { name: /Esta Semana/ })).toBeNull();
  });

  it("CA4: cardName só tira o último trecho quando é de dias e horário", () => {
    expect(cardName("Jiu-Jitsu · Adulto · Gi · Seg, Qua e Sex 19h, Sáb 9h30")).toBe("Jiu-Jitsu · Adulto · Gi");
    expect(cardName("Jiu-Jitsu · 14/11")).toBe("Jiu-Jitsu · 14/11");
    expect(cardName("Muay Thai Adulto · Noite")).toBe("Muay Thai Adulto · Noite");
  });
});
