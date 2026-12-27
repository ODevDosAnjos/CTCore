import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { server } from "@/mocks/server";
import { AddressFields, type AddressValue } from "./AddressFields";

const LABELS = { postalCode: "CEP", street: "Rua", number: "Número", complement: "Complemento", district: "Bairro", city: "Cidade", state: "UF", stateChoose: "Escolha" };
const EMPTY: AddressValue = { postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "" };
const SE = { street: "Praça da Sé", district: "Sé", city: "São Paulo", state: "SP" };

function Harness() {
  const [value, setValue] = useState(EMPTY);
  return <AddressFields value={value} onChange={setValue} errors={{}} labels={LABELS} />;
}

describe("AddressFields (CA9)", () => {
  it("ao completar o CEP preenche rua, bairro, cidade e UF e leva o foco ao número", async () => {
    server.use(http.get("/api/v1/postal-codes/01001000", () => HttpResponse.json(SE)));
    render(<Harness />);
    await userEvent.type(screen.getByLabelText("CEP"), "01001000");
    await waitFor(() => expect(screen.getByLabelText("Rua")).toHaveValue("Praça da Sé"));
    expect(screen.getByLabelText("CEP")).toHaveValue("01001-000");
    expect(screen.getByLabelText("Bairro")).toHaveValue("Sé");
    expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo");
    expect(screen.getByLabelText("UF")).toHaveValue("SP");
    expect(screen.getByLabelText("Número")).toHaveFocus();
  });

  it("CEP não achado ou consulta com erro: aviso discreto e os campos seguem editáveis à mão", async () => {
    server.use(http.get("/api/v1/postal-codes/:cep", () => HttpResponse.json({ code: "POSTAL_CODE_NOT_FOUND" }, { status: 404 })));
    render(<Harness />);
    await userEvent.type(screen.getByLabelText("CEP"), "00000000");
    expect(await screen.findByText("Não achamos o CEP; preencha o endereço.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Rua"), "Rua Nova");
    expect(screen.getByLabelText("Rua")).toHaveValue("Rua Nova");
  });

  it("o que foi digitado à mão durante a consulta não é sobrescrito", async () => {
    let release = () => {};
    const gate = new Promise<void>((r) => (release = r));
    server.use(
      http.get("/api/v1/postal-codes/01001000", async () => {
        await gate;
        return HttpResponse.json(SE);
      }),
    );
    render(<Harness />);
    await userEvent.type(screen.getByLabelText("CEP"), "01001000");
    expect(await screen.findByText("Buscando o CEP…")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Rua"), "Minha rua");
    release();
    await waitFor(() => expect(screen.getByLabelText("Cidade")).toHaveValue("São Paulo"));
    expect(screen.getByLabelText("Rua")).toHaveValue("Minha rua");
  });
});
