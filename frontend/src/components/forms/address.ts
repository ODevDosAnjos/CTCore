import { onlyDigits } from "@/components/fields/masks";
import { STATES } from "@/components/fields/states";
import type { AddressField, AddressValue } from "./AddressFields";

// RN-ALU-01: o endereço do aluno é opcional, mas todo ou nada (só o complemento é opcional).
export const EMPTY_ADDRESS: AddressValue = { postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "" };
const FIELDS = Object.keys(EMPTY_ADDRESS) as AddressField[];

export const hasAddress = (v: AddressValue): boolean => FIELDS.some((f) => v[f].trim() !== "");

/** Tudo em branco não é erro; com qualquer campo preenchido, os que faltam acusam. */
export function addressErrors(v: AddressValue, messages: { required: string; postalCode: string }): Partial<Record<AddressField, string>> {
  const errors: Partial<Record<AddressField, string>> = {};
  if (!hasAddress(v)) return errors;
  if (onlyDigits(v.postalCode).length !== 8) errors.postalCode = messages.postalCode;
  for (const f of ["street", "number", "district", "city"] as const) if (!v[f].trim()) errors[f] = messages.required;
  if (!(STATES as readonly string[]).includes(v.state)) errors.state = messages.required;
  return errors;
}

/** Os sete campos no formato do servidor: texto aparado, CEP só em dígitos e vazio como nulo. */
export function addressBody(v: AddressValue) {
  const text = (s: string) => s.trim() || null;
  return {
    postalCode: onlyDigits(v.postalCode) || null,
    street: text(v.street),
    number: text(v.number),
    complement: text(v.complement),
    district: text(v.district),
    city: text(v.city),
    state: v.state || null,
  };
}
