import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { HIDDEN_FIELDS } from "@/features/data-security/auditFields";
import ptBR from "@/i18n/pt-BR.json";

// RF-AUD-02, CA6 (R9): todo campo gravado pelo servidor na auditoria tem rótulo, ou está marcado como oculto.
const java = join(__dirname, "..", "..", "..", "backend", "src", "main", "java");
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : n.endsWith(".java") ? [join(dir, n)] : []));
// Quem grava auditoria, mais as regras da organização, que só devolvem o mapa gravado por OrganizationProfile.
const sources = files(java)
  .map((f) => [f, readFileSync(f, "utf8")] as const)
  .filter(([f, s]) => (s.includes("AuditEntry") && !f.includes(`${join("ctcore", "audit")}`)) || f.endsWith("OrganizationRules.java"));

// Chaves de parâmetros de consulta, de e-mail e de mapas internos desses mesmos arquivos: não são campos gravados.
const NOT_FIELDS = [
  "APPROVED", "BLOCKING_SOON", "CHARGED_BACK", "DISPUTED", "EXPIRED", "OVER_30", "REFUNDED", "REFUSED", "UP_TO_30",
  "acc", "emailArgs", "mod", "now", "offset", "org", "q", "reach", "unit",
];

/** Chaves literais: `put("x"`, `Map.of("x", …)`, `entry("x"` e os apelidos SQL `as \"x\"`. */
export function keys(source: string): string[] {
  const found = [...source.matchAll(/\.put(?:IfAbsent)?\(\s*"([A-Za-z_]\w*)"|as \\"([A-Za-z_]\w*)\\"/g)].map((m) => m[1] ?? m[2]);
  for (const m of source.matchAll(/(?:Map\.of|Map\.entry|\bentry)\(/g)) {
    const parts: string[] = [""];
    let depth = 1;
    let quoted = false;
    for (let i = m.index + m[0].length; depth && i < source.length; i++) {
      const c = source[i];
      if (quoted) {
        if (c === "\\") parts[parts.length - 1] += c + source[++i];
        else {
          quoted = c !== '"';
          parts[parts.length - 1] += c;
        }
        continue;
      }
      if (c === '"') quoted = true;
      else if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      if (c === "," && depth === 1) parts.push("");
      else if (depth) parts[parts.length - 1] += c;
    }
    const names = m[0] === "Map.of(" ? parts.filter((_, i) => i % 2 === 0) : parts.slice(0, 1);
    for (const p of names) {
      const name = /^"([A-Za-z_]\w*)"$/.exec(p.trim());
      if (name) found.push(name[1]);
    }
  }
  return found;
}

export const missing = (fields: string[]) => fields.filter((f) => !(f in ptBR.audit.fields) && !HIDDEN_FIELDS.includes(f) && !NOT_FIELDS.includes(f));

describe("auditoria: todo campo gravado tem rótulo ou é oculto (CA6)", () => {
  // Fora dos literais: as colunas sem apelido de `PayableWrite.SNAPSHOT` e os componentes dos registros gravados como objeto.
  const BY_HAND = ["description", "category", "kind", "observation", "status", "color", "secondaryColor", "maxDegree", "kids", "minAge", "maxAge"];
  const fields = [...new Set([...sources.flatMap(([, s]) => keys(s)), ...BY_HAND])];

  it("campo do servidor sem rótulo reprova", () => {
    expect(fields.length).toBeGreaterThan(150);
    expect(missing(fields)).toEqual([]);
  });

  it("caso negativo: campo novo sem rótulo é pego", () => {
    expect(missing(keys('after.put("campoNovo", 1); Map.of("name", x, "outroNovo", y); "select a as \\"apelidoNovo\\""'))).toEqual(["campoNovo", "apelidoNovo", "outroNovo"]);
  });
});
