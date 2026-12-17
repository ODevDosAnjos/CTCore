import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { Drawer } from "./drawer";

function Harness({ onChange }: { onChange: (v: boolean) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Abrir</button>
      <Drawer
        open={open}
        onOpenChange={(v) => {
          onChange(v);
          setOpen(v);
        }}
        title="Jiu-Jitsu"
        eyebrow="Turma"
        action={{ label: "Salvar", onClick: () => {} }}
        moreActions={[{ key: "a", label: "Avisar", onSelect: () => {} }, { key: "b", label: "Ver", onSelect: () => {} }, { key: "c", label: "Cancelar aula", onSelect: () => {}, danger: true }]}
      >
        <p>corpo</p>
      </Drawer>
    </>
  );
}

it("CA1: diálogo com título como nome, rodapé, Esc e fechar chamam onOpenChange(false) e o foco volta ao botão", async () => {
  const user = userEvent.setup();
  const calls: boolean[] = [];
  render(<Harness onChange={(v) => calls.push(v)} />);
  const opener = screen.getByRole("button", { name: "Abrir" });
  await user.click(opener);
  const dialog = await screen.findByRole("dialog", { name: "Jiu-Jitsu" });
  expect(dialog).toHaveClass("sm:w-[min(560px,100%)]");
  expect(screen.getByRole("heading", { name: "Jiu-Jitsu" })).toHaveClass("uppercase");
  expect(screen.getByText("Turma")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Salvar" })).toBeVisible();
  await user.keyboard("{Escape}");
  expect(calls.at(-1)).toBe(false);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(opener).toHaveFocus();
  await user.click(opener);
  await user.click(await screen.findByRole("button", { name: "Fechar" }));
  expect(calls.at(-1)).toBe(false);
  expect(opener).toHaveFocus();
});

it("CA1: uma ação visível e o ⋯ \"Ações de <título>\" com a destrutiva por último e em vermelho", async () => {
  const user = userEvent.setup();
  render(<Harness onChange={() => {}} />);
  await user.click(screen.getByRole("button", { name: "Abrir" }));
  await user.click(await screen.findByRole("button", { name: "Ações de Jiu-Jitsu" }));
  const items = screen.getAllByRole("menuitem");
  expect(items.map((i) => i.textContent)).toEqual(["Avisar", "Ver", "Cancelar aula"]);
  expect(items[2]).toHaveClass("text-danger-foreground");
});

it("CA2/CA3: sem moreActions não há ⋯; o botão do rodapé não quebra linha e o rodapé não quebra", async () => {
  render(
    <Drawer open onOpenChange={() => {}} title="Plano" action={{ label: "Reativar este plano com um nome bem comprido", onClick: () => {} }}>
      <p>corpo</p>
    </Drawer>,
  );
  expect(screen.queryByRole("button", { name: /Ações de/ })).toBeNull();
  const b = screen.getByRole("button", { name: /Reativar/ });
  expect(b).toHaveClass("whitespace-nowrap");
  expect(b.parentElement).toHaveClass("flex-nowrap");
});

it("CA4: sem ação e sem moreActions não há rodapé", () => {
  render(
    <Drawer open onOpenChange={() => {}} title="Plano">
      <p>corpo</p>
    </Drawer>,
  );
  expect(screen.queryByRole("button", { name: /Ações de/ })).toBeNull();
  expect(document.querySelector(".border-t")).toBeNull();
});
