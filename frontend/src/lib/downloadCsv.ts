// Nomes vêm de digitação: célula que o Excel leria como fórmula ganha um apóstrofo.
const cell = (value: string) => {
  const safe = /^[=+\-@\t\r\n]/.test(value) ? `'${value}` : value;
  return /[;"\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
};

/** RN-EXP-01: CSV que o Excel em pt-BR abre direto (BOM, `;` e CRLF), salvo por um link criado no código. */
export function downloadCsv(fileName: string, header: string[], rows: string[][]): void {
  const text = [header, ...rows].map((row) => row.map(cell).join(";") + "\r\n").join("");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + text], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
