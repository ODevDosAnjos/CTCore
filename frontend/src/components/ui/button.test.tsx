import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Mail } from "lucide-react";
import { Button } from "./button";
import { axeViolations } from "@/test/axe";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";

const VARIANTS = ["primary", "secondary", "ghost", "ghostMuted", "danger", "dangerSolid", "accent", "default", "outline"] as const;
const SIZES = { sm: "h-8", md: "h-10", lg: "h-12" } as const;

describe("Button", () => {
  it.each(Object.entries(SIZES))("CA1: tamanho %s tem %s e alvo de 44 px (CA3)", (size, h) => {
    render(<Button size={size as keyof typeof SIZES}>Salvar</Button>);
    const b = screen.getByRole("button", { name: "Salvar" });
    expect(b).toHaveClass(h, "after:min-h-11", "after:min-w-11");
  });

  it.each(VARIANTS)("CA1: variante %s só usa tokens", async (variant) => {
    const { container } = render(<Button variant={variant}>Ok</Button>);
    expect(screen.getByRole("button").className).not.toMatch(/#[0-9a-f]{3,8}|-(red|gray|green|blue)-\d/i);
    expect(await axeViolations(container)).toEqual([]);
  });

  it.each(VARIANTS)("CA1: variante %s tem hover: e active:", (variant) => {
    render(<Button variant={variant}>Ok</Button>);
    const c = screen.getByRole("button").className;
    expect(c).toMatch(/(^| )hover:/);
    expect(c).toMatch(/(^| )active:/);
  });

  it("817: ghostMuted é o ghost com o texto apagado", () => {
    render(<Button variant="ghostMuted">Voltar</Button>);
    const b = screen.getByRole("button");
    expect(b).toHaveClass("text-muted-foreground", "hover:bg-accent", "hover:text-accent-foreground", "active:bg-accent/70");
    expect(b).not.toHaveClass("text-foreground");
  });

  it("CA2: clique tem escala só com movimento permitido e não age desabilitado", () => {
    render(<Button disabled>Ok</Button>);
    expect(screen.getByRole("button").className).toContain("motion-safe:active:scale-[0.98]");
    expect(screen.getByRole("button").className).toContain("motion-safe:disabled:active:scale-100");
  });

  it("CA1: ícone antes do texto", () => {
    render(<Button icon={<Mail data-testid="i" />}>Enviar</Button>);
    expect(screen.getByRole("button").firstElementChild).toBe(screen.getByTestId("i"));
  });

  it("CA2: carregando não clica, anuncia e mostra indicador", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}>Salvar</Button>);
    const b = screen.getByRole("button");
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(b).toHaveAttribute("aria-busy", "true");
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b.querySelector("svg.animate-spin")).not.toBeNull();
    expect(screen.getByText("Carregando")).toBeInTheDocument();
  });

  it("CA5: sem loading volta ao normal", () => {
    render(<Button>Salvar</Button>);
    const b = screen.getByRole("button");
    expect(b).not.toHaveAttribute("aria-busy");
    expect(b).not.toHaveAttribute("aria-disabled");
    expect(b.querySelector("svg")).toBeNull();
  });

  it("CA2: desabilitado com motivo fica aria-disabled, com dica e sem clique", async () => {
    const onClick = vi.fn();
    render(<Button disabled disabledReason="Falta o CPF" onClick={onClick}>Salvar</Button>);
    const b = screen.getByRole("button");
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAttribute("title", "Falta o CPF");
    expect(b).toHaveAccessibleDescription("Falta o CPF");
  });

  it("clique normal e disabled simples seguem como antes", async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Ir</Button>);
    await userEvent.click(screen.getByRole("button"));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Button disabled>Ir</Button>);
    expect(screen.getByRole("button")).toBeDisabled();
  });
});

describe("Button em Somente leitura (RF-ASS-05)", () => {
  const reason = "Assinatura em somente leitura: pague a fatura para voltar a cadastrar e alterar.";
  const ro = (ui: React.ReactElement) => render(<ReadOnlyContext.Provider value>{ui}</ReadOnlyContext.Provider>);

  it("CA1: submit fica desabilitado, focável, com o motivo, e o clique não envia", async () => {
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const { container } = ro(<form onSubmit={onSubmit}><Button type="submit">Salvar</Button></form>);
    const b = screen.getByRole("button", { name: /Salvar/ });
    expect(b).toHaveAttribute("aria-disabled", "true");
    expect(b).toHaveAccessibleDescription(reason);
    expect(b).toHaveAttribute("title", reason);
    b.focus();
    expect(b).toHaveFocus();
    await userEvent.click(b);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("CA1: writes trava botão de clique; sem writes e sem submit segue ativo; writes=false libera o submit", async () => {
    const onClick = vi.fn();
    ro(<><Button writes onClick={onClick}>Apagar</Button><Button type="button">Ver</Button><Button type="submit" writes={false}>Buscar</Button></>);
    await userEvent.click(screen.getByRole("button", { name: /Apagar/ }));
    expect(onClick).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Ver" })).not.toHaveAttribute("aria-disabled");
    expect(screen.getByRole("button", { name: "Buscar" })).not.toHaveAttribute("aria-disabled");
  });

  it("CA3: link (asChild) nunca é barrado", () => {
    ro(<Button asChild writes><a href="/x">Ir</a></Button>);
    expect(screen.getByRole("link", { name: "Ir" })).not.toHaveAttribute("aria-disabled");
  });

  it("CA4: fora de Somente leitura nada muda", () => {
    render(<Button type="submit" writes>Salvar</Button>);
    expect(screen.getByRole("button")).not.toHaveAttribute("aria-disabled");
  });

  it("mantém o motivo próprio de quem já vinha desabilitado", () => {
    ro(<Button writes disabled disabledReason="Outro motivo">Salvar</Button>);
    expect(screen.getByRole("button")).toHaveAccessibleDescription("Outro motivo");
  });
});
