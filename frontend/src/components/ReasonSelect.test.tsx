import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { ReasonSelect } from "./ReasonSelect";
import { EMPTY_REASON, REASON_CODES, reasonBody, reasonValid, type ReasonValue } from "@/features/reasons/reasons";
import { reasonLabel } from "@/features/reasons/reasonLabel";

function Harness({ onValue }: { onValue?: (v: ReasonValue) => void }) {
  const [v, setV] = useState(EMPTY_REASON);
  return (
    <ReasonSelect
      context="CANCEL_CHARGE"
      value={v}
      onChange={(n) => {
        setV(n);
        onValue?.(n);
      }}
      label="Motivo"
    />
  );
}

describe("ReasonSelect (CA1, CA2)", () => {
  it("lista o contexto com Outro por último e sem texto até escolher Outro", async () => {
    render(<Harness />);
    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Selecione o Motivo", "Lançada por Engano", "Não É Devida", "Acordo com o Aluno", "Duplicada", "Outro"]);
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByRole("combobox", { name: /Motivo/ }), "OTHER");
    expect(screen.getByRole("textbox", { name: /Descreva o Motivo/ })).toBeInTheDocument();
    expect(screen.getByText("0/200")).toBeInTheDocument();
  });

  it("trocar para um motivo da lista descarta o texto digitado", async () => {
    let last: ReasonValue = EMPTY_REASON;
    render(<Harness onValue={(v) => (last = v)} />);
    await userEvent.selectOptions(screen.getByRole("combobox"), "OTHER");
    await userEvent.type(screen.getByRole("textbox"), "algum texto");
    expect(last).toEqual({ code: "OTHER", text: "algum texto" });
    await userEvent.selectOptions(screen.getByRole("combobox"), "DUPLICATE");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(last).toEqual({ code: "DUPLICATE", text: "" });
  });

  it("erro do texto só depois de sair do campo; 3 e 200 caracteres passam", async () => {
    render(<Harness />);
    await userEvent.selectOptions(screen.getByRole("combobox"), "OTHER");
    const text = screen.getByRole("textbox");
    await userEvent.type(text, "ab");
    expect(screen.queryByText(/3 a 200 caracteres/)).not.toBeInTheDocument();
    await userEvent.tab();
    expect(screen.getByText("Descreva o motivo em 3 a 200 caracteres.")).toBeInTheDocument();
    expect(text).toHaveAttribute("aria-invalid", "true");
    await userEvent.type(text, "c");
    expect(screen.queryByText(/3 a 200 caracteres/)).not.toBeInTheDocument();
  });
});

describe("regras do valor", () => {
  it("valida e monta o corpo", () => {
    expect(reasonValid(EMPTY_REASON)).toBe(false);
    expect(reasonValid(EMPTY_REASON, true)).toBe(true);
    expect(reasonValid({ code: "DUPLICATE", text: "" })).toBe(true);
    for (const text of ["", "ab", "   ", "x".repeat(201)]) expect(reasonValid({ code: "OTHER", text })).toBe(false);
    for (const text of ["abc", "x".repeat(200)]) expect(reasonValid({ code: "OTHER", text })).toBe(true);
    expect(reasonBody({ code: "DUPLICATE", text: "sobra" })).toEqual({ reason: "DUPLICATE" });
    expect(reasonBody({ code: "OTHER", text: " abc " })).toEqual({ reason: "OTHER", reasonText: "abc" });
    expect(reasonBody(EMPTY_REASON)).toEqual({});
  });

  it("rótulo: texto do Outro (ou antigo) ou o do código", () => {
    const t = (k: string) => k;
    expect(reasonLabel(t, "OTHER", "meu texto")).toBe("meu texto");
    expect(reasonLabel(t, null, "texto antigo")).toBe("texto antigo");
    expect(reasonLabel(t, "AGREEMENT", null)).toBe("reasons.AGREEMENT");
    expect(reasonLabel(t, null, null)).toBe("");
  });

  it("todo código do catálogo tem rótulo", async () => {
    const pt = (await import("@/i18n/pt-BR.json")).default as { reasons: Record<string, string> };
    for (const codes of Object.values(REASON_CODES)) for (const c of codes) expect(pt.reasons[c], c).toBeTruthy();
  });
});
