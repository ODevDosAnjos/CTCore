import { addressBody, addressErrors, EMPTY_ADDRESS, hasAddress } from "./address";

const messages = { required: "obrigatório", postalCode: "CEP incompleto" };
const full = { postalCode: "01001-000", street: " Rua A ", number: "10", complement: "", district: "Centro", city: "Rio", state: "RJ" };

describe("endereço opcional, tudo ou nada (issue 1292)", () => {
  it("tudo em branco, mesmo só com espaços, não é erro e vira sete nulos", () => {
    const blank = { ...EMPTY_ADDRESS, street: "  ", complement: " " };
    expect(hasAddress(blank)).toBe(false);
    expect(addressErrors(blank, messages)).toEqual({});
    expect(addressBody(blank)).toEqual({ postalCode: null, street: null, number: null, complement: null, district: null, city: null, state: null });
  });

  it("qualquer campo, inclusive só o complemento, exige os outros menos o complemento", () => {
    expect(addressErrors({ ...EMPTY_ADDRESS, complement: "Apto 2" }, messages)).toEqual({
      postalCode: "CEP incompleto", street: "obrigatório", number: "obrigatório", district: "obrigatório", city: "obrigatório", state: "obrigatório",
    });
    expect(addressErrors({ ...EMPTY_ADDRESS, postalCode: "01001-000" }, messages)).toEqual({
      street: "obrigatório", number: "obrigatório", district: "obrigatório", city: "obrigatório", state: "obrigatório",
    });
    expect(addressErrors({ ...full, postalCode: "01001" }, messages)).toEqual({ postalCode: "CEP incompleto" });
  });

  it("completo não tem erro e vai aparado, com o CEP só em dígitos", () => {
    expect(hasAddress(full)).toBe(true);
    expect(addressErrors(full, messages)).toEqual({});
    expect(addressBody(full)).toEqual({ postalCode: "01001000", street: "Rua A", number: "10", complement: null, district: "Centro", city: "Rio", state: "RJ" });
  });

  it("só olha os sete campos do endereço, mesmo num rascunho maior", () => {
    const draft = { ...EMPTY_ADDRESS, name: "Pessoa Fictícia" };
    expect(hasAddress(draft)).toBe(false);
    expect(Object.keys(addressBody(draft))).toHaveLength(7);
  });
});
