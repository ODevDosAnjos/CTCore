import { render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { Field, Input } from "@/components/ui/field";
import { FormFooter } from "./form-footer";

describe("FormFooter", () => {
  it("fica preso embaixo, acima das abas do celular", () => {
    render(<FormFooter><button type="button">Salvar</button></FormFooter>);
    const bar = screen.getByRole("button", { name: "Salvar" }).parentElement!;
    expect(bar.className).toContain("sticky");
    expect(bar.className).toContain("bottom-14");
    expect(bar.className).toContain("md:bottom-0");
  });
});

describe("FormFooter leva ao erro da gravação (issue 1200, CA3)", () => {
  const original = Element.prototype.scrollIntoView;
  const scroll = vi.fn();
  beforeEach(() => {
    scroll.mockClear();
    Element.prototype.scrollIntoView = function (this: Element) {
      scroll(this.textContent);
    };
  });
  afterEach(() => {
    Element.prototype.scrollIntoView = original;
  });
  type P = { busy: boolean; error?: string; notice?: string; outside?: boolean };
  function Tela({ busy, error, notice, outside }: P) {
    const footer = <FormFooter><button type="button">Salvar</button></FormFooter>;
    return (
      <div>
        <form aria-busy={busy}>
          <div role="alert">Aviso permanente</div>
          <Field label="CPF" error={error}>{(c) => <Input {...c} />}</Field>
          {notice && <div role="alert">{notice}</div>}
          {!outside && footer}
        </form>
        {outside && footer}
      </div>
    );
  }

  it.each([false, true])("campo recusado pelo servidor recebe o foco uma vez só (rodapé fora do formulário: %s)", (outside) => {
    const { rerender } = render(<Tela busy={false} outside={outside} />);
    rerender(<Tela busy outside={outside} />);
    rerender(<Tela busy={false} error="Já cadastrado" outside={outside} />);
    expect(screen.getByLabelText("CPF")).toHaveFocus();
    expect(scroll).toHaveBeenCalledTimes(1);
    screen.getByRole("button", { name: "Salvar" }).focus();
    rerender(<Tela busy={false} error="Já cadastrado agora" outside={outside} />); // novo desenho sem gravação
    expect(screen.getByRole("button", { name: "Salvar" })).toHaveFocus();
    expect(scroll).toHaveBeenCalledTimes(1);
  });

  it("aviso que não é de campo é rolado para a vista, e não o que já estava lá", () => {
    const { rerender } = render(<Tela busy={false} />);
    rerender(<Tela busy />);
    rerender(<Tela busy={false} notice="Não foi possível salvar" />);
    expect(scroll.mock.calls).toEqual([["Não foi possível salvar"]]);
  });

  it("gravação que deu certo, ou erro sem gravação, não move nada", () => {
    const { rerender } = render(<Tela busy={false} />);
    rerender(<Tela busy={false} error="Data no futuro" />);
    rerender(<Tela busy={false} />);
    rerender(<Tela busy />);
    rerender(<Tela busy={false} />);
    expect(scroll).not.toHaveBeenCalled();
    expect(document.body).toHaveFocus();
  });
});
