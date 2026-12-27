// CPF e telefone não vão para o endereço (docs/design/README.md, "Rotas e telas", regra 5): o endereço leva uma senha sorteada e o termo
// fica só na memória da página. Some no F5 e quando a conta ou o vínculo muda.
const terms = new Map<string, string>();

/** Só números e sinais, com 4 algarismos ou mais: CPF, telefone ou parte deles. */
const isPersonal = (term: string) => /^[\d\s()./+-]+$/.test(term) && term.replace(/\D/g, "").length >= 4;

/** O que vai para o endereço no lugar do termo. A senha é sorteada, nunca calculada a partir dele. */
export function hideTerm(term: string): string {
  if (!isPersonal(term)) return term;
  const key = `~${[...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  terms.set(key, term);
  return key;
}

/** O termo do endereço; vazio quando a senha não é mais conhecida. */
export const showTerm = (value: string) => (/^~[0-9a-f]{16}$/.test(value) ? (terms.get(value) ?? "") : value);

export const forgetTerms = () => terms.clear();
