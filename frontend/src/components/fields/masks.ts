// Funções puras de máscara e validação. Não formatam para exibição fora dos campos (isso é da #9).

export const onlyDigits = (s: string) => s.replace(/\D/g, "");

export function formatCpf(raw: string): string {
  const d = onlyDigits(raw).slice(0, 11);
  return d
    .replace(/^(\d{3})(\d)/, "$1.$2")
    .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/^(\d{3})\.(\d{3})\.(\d{3})(\d)/, "$1.$2.$3-$4");
}

export function isValidCpf(raw: string): boolean {
  const d = onlyDigits(raw);
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(d[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

// Telefone colado com o código do país (+55 92 99123-4567) perde o 55; com 11 dígitos, 55 é DDD e fica.
export function normalizePhone(raw: string): string {
  const d = onlyDigits(raw);
  return d.length > 11 && d.startsWith("55") ? d.slice(2) : d;
}

export function formatPhone(raw: string): string {
  const d = normalizePhone(raw).slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  const split = d.length > 10 ? 7 : 6;
  const head = `(${d.slice(0, 2)}) ${d.slice(2, split)}`;
  return d.length > split ? `${head}-${d.slice(split)}` : head;
}

// DDD de 2 dígitos (11 a 99, sem zero no segundo); 10 dígitos (fixo) ou 11 (celular, começa com 9).
export function isValidPhone(raw: string): boolean {
  const d = normalizePhone(raw);
  if (!/^[1-9][1-9]/.test(d)) return false;
  return d.length === 10 || (d.length === 11 && d[2] === "9");
}

const MAX_MONEY_DIGITS = 12;

// Dígitos de `raw`, um a um, mantendo só os que não passam de `max`: "31" com max 30 fica "3". Vazio se não há dígito.
export function clampDigits(raw: string, max: number): string {
  let acc = "";
  for (const d of onlyDigits(raw)) {
    const next = Number(acc + d);
    if (next <= max) acc = String(next);
  }
  return acc;
}

// Dígitos digitados viram centavos inteiros (até `max`); vazio vira null.
export function parseMoney(raw: string, max?: number): number | null {
  const d = clampDigits(raw, Math.min(max ?? Infinity, 10 ** MAX_MONEY_DIGITS - 1));
  return d ? Number(d) : null;
}

// Valor colado está em reais ("R$ 1.250", "1250", "1.250,5", "12.50"), não em centavos digitados.
// Com vírgula, ela é o decimal e os pontos são milhar; sem vírgula, ponto seguido de 1 ou 2 dígitos é decimal.
// Devolve centavos, ou null se o texto não for um valor (o campo segue a digitação normal).
export function parsePastedMoney(text: string): number | null {
  const s = text.replace(/R\$|\s/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  let int = s;
  let dec = "";
  const comma = s.lastIndexOf(",");
  if (comma >= 0) {
    int = s.slice(0, comma);
    dec = s.slice(comma + 1);
  } else {
    const m = /^(.*)\.(\d{1,2})$/.exec(s);
    if (m) [, int, dec] = m;
  }
  int = int.replace(/\./g, "");
  if (!/^\d+$/.test(int) || !/^\d{0,2}$/.test(dec) || int.length + 2 > MAX_MONEY_DIGITS) return null;
  return Number(int) * 100 + Number(dec.padEnd(2, "0"));
}

export function formatMoney(cents: number | null): string {
  if (cents === null) return "";
  const reais = Math.floor(cents / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `R$ ${reais},${String(cents % 100).padStart(2, "0")}`;
}

export function formatDate(raw: string): string {
  const d = onlyDigits(raw).slice(0, 8);
  return d.replace(/^(\d{2})(\d)/, "$1/$2").replace(/^(\d{2})\/(\d{2})(\d)/, "$1/$2/$3");
}

// dd/mm/aaaa -> aaaa-mm-dd; null se incompleta ou inexistente (ex.: 31/02).
export function parseDate(display: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (y < 1 || dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

export function isValidCnpj(raw: string): boolean {
  const d = onlyDigits(raw);
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const dv = (weights: number[]) => {
    const sum = weights.reduce((acc, w, i) => acc + Number(d[i]) * w, 0);
    const r = sum % 11;
    return r < 2 ? 0 : 11 - r;
  };
  return dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
}

// Titular da organização: até 11 dígitos é CPF, acima é CNPJ.
export function formatCpfCnpj(raw: string): string {
  const d = onlyDigits(raw).slice(0, 14);
  if (d.length <= 11) return formatCpf(d);
  return d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{0,2})$/, (_, a, b, c, e, f) => `${a}.${b}.${c}/${e}${f ? `-${f}` : ""}`);
}

export const isValidCpfOrCnpj = (raw: string) => isValidCpf(raw) || isValidCnpj(raw);

// CEP: 8 dígitos, com hífen depois do quinto.
export function formatCep(raw: string): string {
  const d = onlyDigits(raw).slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}
