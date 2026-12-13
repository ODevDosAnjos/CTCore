import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { vi } from "vitest";
import { Field, Input } from "@/components/ui/field";
import { useFormErrors } from "./useFormErrors";

function Form({ onSubmit }: { onSubmit: (hasError: boolean) => void }) {
  const [name, setName] = useState("");
  const f = useFormErrors(() => ({ name: name.trim() ? undefined : "Informe o nome" }));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(f.touchAll());
      }}
    >
      <Field label="Nome" error={f.error("name")}>
        {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} onBlur={() => f.touch("name")} />}
      </Field>
      <button type="submit">Salvar</button>
    </form>
  );
}

describe("useFormErrors (CA12)", () => {
  it("só mostra o erro depois de sair do campo e ele some ao ficar válido", async () => {
    const user = userEvent.setup();
    render(<Form onSubmit={() => {}} />);
    const campo = screen.getByLabelText("Nome");
    expect(screen.queryByText("Informe o nome")).toBeNull();
    await user.click(campo);
    await user.tab();
    expect(screen.getByText("Informe o nome")).toBeInTheDocument();
    await user.type(campo, "Ana");
    expect(screen.queryByText("Informe o nome")).toBeNull();
  });

  it("touchAll devolve true com erro e leva o foco ao primeiro campo com erro", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<Form onSubmit={onSubmit} />);
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onSubmit).toHaveBeenCalledWith(true);
    expect(screen.getByText("Informe o nome")).toBeInTheDocument();
    expect(screen.getByLabelText("Nome")).toHaveFocus();
    await user.type(screen.getByLabelText("Nome"), "Ana");
    await user.click(screen.getByRole("button", { name: "Salvar" }));
    expect(onSubmit).toHaveBeenLastCalledWith(false);
  });
});

describe("useFormErrors, erro na hora (CA2)", () => {
  it("touch na digitação mostra o erro sem sair do campo", async () => {
    function Now() {
      const [cpf, setCpf] = useState("");
      const f = useFormErrors(() => ({ cpf: cpf.length === 11 && cpf !== "52998224725" ? "CPF inválido" : undefined }));
      return (
        <Field label="CPF" error={f.error("cpf")}>
          {(c) => <Input {...c} value={cpf} onChange={(e) => { setCpf(e.target.value); if (e.target.value.length === 11) f.touch("cpf"); }} />}
        </Field>
      );
    }
    render(<Now />);
    await userEvent.type(screen.getByLabelText("CPF"), "1234567890");
    expect(screen.queryByText("CPF inválido")).toBeNull();
    await userEvent.type(screen.getByLabelText("CPF"), "1");
    expect(screen.getByText("CPF inválido")).toBeInTheDocument();
  });
});
