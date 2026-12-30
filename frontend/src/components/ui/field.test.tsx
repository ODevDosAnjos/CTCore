import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Field, Input, Select, Textarea } from "./field";
import { Checkbox } from "./checkbox";
import { Switch } from "./switch";
import { RadioCard } from "./radio-card";

describe("Field (CA8)", () => {
  it("liga rótulo, dica, erro, obrigatório e inválido ao controle", () => {
    render(
      <Field label="Nome" required hint="Como no documento" error="Obrigatório">
        {(c) => <Input {...c} />}
      </Field>,
    );
    const input = screen.getByLabelText(/Nome/);
    expect(input).toHaveAttribute("aria-required", "true");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(ids).toHaveLength(2);
    expect(document.getElementById(ids[0])).toHaveTextContent("Como no documento");
    expect(document.getElementById(ids[1])).toHaveTextContent("Obrigatório");
  });

  it("sem dica nem erro não declara describedby nem invalid", () => {
    render(<Field label="Nome">{(c) => <Select {...c} />}</Field>);
    const sel = screen.getByLabelText("Nome");
    expect(sel).not.toHaveAttribute("aria-describedby");
    expect(sel).not.toHaveAttribute("aria-invalid");
  });
});

describe("controles (CA9)", () => {
  it("Textarea conta o uso", async () => {
    render(<Textarea aria-label="Obs" maxLength={10} />);
    expect(screen.getByText("0/10")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Obs"), "abc");
    expect(screen.getByText("3/10")).toBeInTheDocument();
  });

  it("Checkbox alterna por clique e Espaço", async () => {
    const u = userEvent.setup();
    render(<Checkbox label="Aceito" />);
    const box = screen.getByRole("checkbox", { name: "Aceito" });
    await u.click(box);
    expect(box).toBeChecked();
    await u.keyboard(" ");
    expect(box).not.toBeChecked();
  });

  it("Switch tem role e estado e alterna por clique, Espaço e Enter", async () => {
    const u = userEvent.setup();
    function Demo() {
      const [on, setOn] = useState(false);
      return <Switch label="Avisos" checked={on} onCheckedChange={setOn} />;
    }
    render(<Demo />);
    const sw = screen.getByRole("switch", { name: "Avisos" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await u.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
    await u.keyboard(" ");
    expect(sw).toHaveAttribute("aria-checked", "false");
    await u.keyboard("{Enter}");
    expect(sw).toHaveAttribute("aria-checked", "true");
  });

  it("RadioCard: clique e setas mudam a escolha no grupo", async () => {
    const u = userEvent.setup();
    render(
      <div role="radiogroup" aria-label="Plano">
        <RadioCard name="p" value="a" label="Mensal" description="Todo mês" defaultChecked />
        <RadioCard name="p" value="b" label="Anual" />
      </div>,
    );
    const [a, b] = screen.getAllByRole("radio");
    expect(a).toBeChecked();
    expect(screen.getByText("Todo mês")).toBeInTheDocument();
    await u.click(b);
    expect(b).toBeChecked();
    await u.keyboard("{ArrowLeft}");
    expect(a).toBeChecked();
  });
});

describe("466 CA9: esquema de cor do campo", () => {
  it("o campo base declara esquema claro e escuro (ícone do calendário e caixa nativa no tema escuro)", () => {
    render(<Input aria-label="Data" type="date" />);
    expect(screen.getByLabelText("Data")).toHaveClass("[color-scheme:light]", "dark:[color-scheme:dark]");
  });
});

describe("Field obrigatório (CA5)", () => {
  it("o rótulo tem exatamente um asterisco", () => {
    render(<Field label="Nome" required>{(c) => <Input {...c} />}</Field>);
    expect(screen.getByText(/Nome/).textContent?.match(/\*/g)).toHaveLength(1);
  });
});

describe("817: variantes de Input e Textarea", () => {
  it("action põe o controle clicável dentro do campo, à direita, e abre espaço para ele", async () => {
    const onClick = vi.fn();
    render(
      <Input
        aria-label="Senha"
        action={
          <button type="button" onClick={onClick}>
            Mostrar
          </button>
        }
      />,
    );
    const input = screen.getByLabelText("Senha");
    expect(input).toHaveClass("pr-20");
    expect(input.parentElement).toHaveClass("relative", "flex");
    const button = screen.getByRole("button", { name: "Mostrar" });
    expect(input.parentElement).toContainElement(button);
    expect(button.parentElement).toHaveClass("absolute", "inset-y-0", "right-0");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("muted troca o fundo do campo; sem ele, o fundo do cartão", () => {
    render(
      <>
        <Input aria-label="Apagado" muted readOnly />
        <Input aria-label="Comum" />
      </>,
    );
    expect(screen.getByLabelText("Apagado")).toHaveClass("bg-muted");
    expect(screen.getByLabelText("Apagado")).not.toHaveClass("bg-card");
    expect(screen.getByLabelText("Comum")).toHaveClass("bg-card");
    expect(screen.getByLabelText("Comum")).not.toHaveClass("bg-muted", "pr-20");
  });

  it("Textarea embedded sai sem borda nem canto e a altura de quem usa vale", () => {
    render(<Textarea aria-label="Texto" embedded className="min-h-0" />);
    const area = screen.getByLabelText("Texto");
    expect(area).toHaveClass("rounded-none", "border-0", "px-3", "py-3", "min-h-0");
    expect(area).not.toHaveClass("rounded-md", "border", "py-2", "min-h-24");
  });
});
