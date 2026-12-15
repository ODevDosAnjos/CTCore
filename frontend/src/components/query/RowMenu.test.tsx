import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Drawer } from "@/components/ui/drawer";
import { RowMenu } from "./RowMenu";

const actions = [
  { key: "a", label: "Aprovar", onSelect: vi.fn() },
  { key: "r", label: "Recusar", onSelect: vi.fn(), danger: true },
];

const setup = () =>
  render(
    <div data-testid="rolagem" style={{ overflow: "auto", height: 40 }}>
      <RowMenu actions={actions} label="Ações de Ana" />
    </div>,
  );

it("issue 954 CA12: o menu abre numa camada fora da área com rolagem, com a destrutiva por último", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Ações de Ana" }));
  const menu = screen.getByRole("menu", { name: "Ações de Ana" });
  expect(screen.getByTestId("rolagem").contains(menu)).toBe(false);
  expect(document.body.contains(menu)).toBe(true);
  const items = screen.getAllByRole("menuitem").map((i) => i.textContent);
  expect(items).toEqual(["Aprovar", "Recusar"]);
});

it("Esc e clique fora fecham e devolvem o foco; escolher o item fecha e age", async () => {
  const user = userEvent.setup();
  setup();
  const button = screen.getByRole("button", { name: "Ações de Ana" });
  await user.click(button);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(button).toHaveFocus();
  await user.click(button);
  await user.click(document.body);
  expect(screen.queryByRole("menu")).toBeNull();
  await user.click(button);
  await user.click(screen.getByRole("menuitem", { name: "Recusar" }));
  expect(actions[1].onSelect).toHaveBeenCalled();
  expect(screen.queryByRole("menu")).toBeNull();
  expect(button).toHaveFocus();
});

it("rolar a tabela fecha o menu sem mexer na rolagem", async () => {
  const user = userEvent.setup();
  setup();
  await user.click(screen.getByRole("button", { name: "Ações de Ana" }));
  const box = screen.getByTestId("rolagem");
  box.dispatchEvent(new Event("scroll"));
  expect(box.scrollTop).toBe(0);
  expect(await screen.findByRole("button", { name: "Ações de Ana" })).toBeInTheDocument();
  expect(screen.queryByRole("menu")).toBeNull();
});

it("na gaveta, o menu fica dentro do diálogo: setas, Enter e Esc funcionam e o Esc não fecha a gaveta", async () => {
  const user = userEvent.setup();
  const onOpenChange = vi.fn();
  render(
    <Drawer open onOpenChange={onOpenChange} title="Cobrança" moreActions={actions}>
      corpo
    </Drawer>,
  );
  const button = screen.getByRole("button", { name: /Ações de Cobrança/ });
  await user.click(button);
  expect(screen.getByRole("dialog", { name: "Cobrança" }).contains(screen.getByRole("menu"))).toBe(true);
  await vi.waitFor(() => expect(screen.getByRole("menuitem", { name: "Aprovar" })).toHaveFocus());
  await user.keyboard("{ArrowDown}");
  expect(screen.getByRole("menuitem", { name: "Recusar" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(onOpenChange).not.toHaveBeenCalled();
  expect(button).toHaveFocus();
  actions[0].onSelect.mockClear();
  await user.click(button);
  await vi.waitFor(() => expect(screen.getByRole("menuitem", { name: "Aprovar" })).toHaveFocus());
  await user.keyboard("{Enter}");
  expect(actions[0].onSelect).toHaveBeenCalled();
});
