import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { MoneyField, NumberField, PercentField } from "./fields";

describe("campos de valor e número (RNF-48)", () => {
  it("CA1: moeda vazia mostra R$ 0,00, entrega null, ignora letras e volta a vazio", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MoneyField label="Valor" onChange={onChange} />);
    const campo = screen.getByLabelText("Valor");
    expect(campo).toHaveAttribute("placeholder", "R$ 0,00");
    await user.type(campo, "abc12x");
    expect(campo).toHaveValue("R$ 0,12");
    expect(onChange).toHaveBeenLastCalledWith(12);
    await user.clear(campo);
    expect(campo).toHaveValue("");
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("CA2: moeda com max não aceita o dígito que passa, recusa colado acima e acusa depois de sair", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<MoneyField label="Valor" max={5000} onChange={onChange} />);
    const campo = screen.getByLabelText("Valor");
    await user.type(campo, "6000");
    expect(campo).toHaveValue("R$ 6,00");
    await user.clear(campo);
    await user.type(campo, "600");
    await user.paste("R$ 80");
    expect(campo).toHaveValue("R$ 6,00");
    expect(screen.queryByText("Até R$ 50,00")).toBeNull();
    await user.tab();
    expect(screen.getByText("Até R$ 50,00")).toBeInTheDocument();
    await user.click(campo);
    await user.paste("R$ 50");
    expect(campo).toHaveValue("R$ 50,00");
    expect(onChange).toHaveBeenLastCalledWith(5000);
    expect(screen.queryByText("Até R$ 50,00")).toBeNull();
  });

  it("CA2: moeda com min acusa 'A partir de' ao sair", async () => {
    const user = userEvent.setup();
    render(<MoneyField label="Valor" min={1000} onChange={vi.fn()} />);
    await user.type(screen.getByLabelText("Valor"), "500");
    expect(screen.queryByText(/A partir de/)).toBeNull();
    await user.tab();
    expect(screen.getByText("A partir de R$ 10,00")).toBeInTheDocument();
  });

  it("CA3: percentual de 1 a 100 com %, sem 0 nem vazio", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<PercentField label="Percentual" onChange={onChange} />);
    const campo = screen.getByLabelText("Percentual");
    expect(screen.getByText("%")).toBeInTheDocument();
    await user.type(campo, "999");
    expect(campo).toHaveValue("99");
    await user.clear(campo);
    expect(onChange).toHaveBeenLastCalledWith(null);
    await user.paste("12,5%");
    expect(onChange).toHaveBeenLastCalledWith(12);
    await user.clear(campo);
    await user.paste("-5");
    expect(onChange).toHaveBeenLastCalledWith(5);
    await user.clear(campo);
    await user.type(campo, "0");
    await user.tab();
    expect(screen.getByText("Informe um valor de 1 a 100")).toBeInTheDocument();
  });

  it("CA3: percentual vazio acusa só depois de sair", async () => {
    const user = userEvent.setup();
    render(<PercentField label="Percentual" onChange={vi.fn()} />);
    await user.click(screen.getByLabelText("Percentual"));
    expect(screen.queryByText("Informe um valor de 1 a 100")).toBeNull();
    await user.tab();
    expect(screen.getByText("Informe um valor de 1 a 100")).toBeInTheDocument();
  });

  it("CA4: número com faixa não aceita o dígito que passa e acusa fora da faixa e vazio obrigatório", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<NumberField label="Capacidade" min={1} max={30} suffix="alunos" required onChange={onChange} />);
    const campo = screen.getByLabelText(/Capacidade/);
    expect(screen.getByText("alunos")).toBeInTheDocument();
    await user.type(campo, "31");
    expect(campo).toHaveValue("3");
    await user.clear(campo);
    await user.paste("1e3");
    expect(onChange).toHaveBeenLastCalledWith(13);
    await user.clear(campo);
    await user.paste("-4");
    expect(onChange).toHaveBeenLastCalledWith(4);
    await user.clear(campo);
    await user.tab();
    expect(screen.getByText("Campo obrigatório")).toBeInTheDocument();
    await user.type(campo, "0");
    await user.tab();
    expect(screen.getByText("De 1 a 30")).toBeInTheDocument();
    await user.clear(campo);
    await user.type(campo, "7");
    expect(screen.queryByText("De 1 a 30")).toBeNull();
  });
});
