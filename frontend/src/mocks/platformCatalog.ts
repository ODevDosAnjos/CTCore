// RF-PNL-05: catálogo de modalidades e pedidos do painel, em memória, com as regras do servidor (só o Dono). Dados fictícios.
import type { CatalogLevel, PlatformCatalog, PlatformModality, PlatformModalityRequest } from "@/features/platform/usePlatformCatalog";

type Out = { status: number; body?: unknown };

const NAMES = ["Boxe", "Capoeira", "Defesa pessoal", "Jiu-Jitsu", "Judô", "Karatê", "Kickboxing", "Krav Magá", "Kung Fu", "Luta Livre", "MMA", "Muay Thai", "Taekwondo", "Wrestling"];
const modalityId = (i: number) => `00000000-0000-0000-0000-0000000001${String(i).padStart(2, "0")}`;

// O padrão do Jiu-Jitsu da migração (19 níveis).
const belt = (name: string, color: string, secondaryColor: string | null, maxDegree: number, minAge: number, maxAge: number | null): CatalogLevel => ({ name, color, secondaryColor, maxDegree, minAge, maxAge, kids: maxAge !== null });
const jiuJitsu = (): CatalogLevel[] => [
  ...(
    [
      ["Cinza", "#808080", 4],
      ["Amarela", "#FFD700", 7],
      ["Laranja", "#FF8C00", 10],
      ["Verde", "#228B22", 13],
    ] as const
  ).flatMap(([name, color, age]) => [belt(`${name} e Branca`, color, "#FFFFFF", 4, age, 15), belt(name, color, null, 4, age, 15), belt(`${name} e Preta`, color, "#000000", 4, age, 15)]),
  belt("Branca", "#FFFFFF", null, 4, 16, null),
  belt("Azul", "#0000CD", null, 4, 16, null),
  belt("Roxa", "#800080", null, 4, 16, null),
  belt("Marrom", "#8B4513", null, 4, 18, null),
  belt("Preta", "#000000", null, 6, 19, null),
  belt("Coral", "#FF4040", "#000000", 0, 31, null),
  belt("Vermelha", "#DC143C", null, 0, 41, null),
];

const USAGE: Record<string, number> = { "Jiu-Jitsu": 12, "Muay Thai": 5, Judô: 2 };
const initialModalities = (): PlatformModality[] => NAMES.map((name, i) => ({ id: modalityId(i), name, organizations: USAGE[name] ?? 0, levels: name === "Jiu-Jitsu" ? jiuJitsu() : [] }));
const request = (n: number, name: string, note: string | null, organization: string, createdAt: string): PlatformModalityRequest => ({
  id: `00000000-0000-0000-0000-00000000d00${n}`,
  name,
  note,
  organization: { id: `00000000-0000-0000-0000-0000000e000${n}`, name: organization },
  createdAt,
});
const initialRequests = (): PlatformModalityRequest[] => [
  request(1, "Sambo", "Temos uma turma às quartas.", "Team Rocha", "2026-10-15T14:00:00Z"),
  request(2, "Aikido", null, "Academia Horizonte", "2026-10-12T18:30:00Z"),
];

let modalities = initialModalities();
let requests = initialRequests();
let serial = 0;

export const resetPlatformCatalog = () => {
  modalities = initialModalities();
  requests = initialRequests();
  serial = 0;
};
export const setMockCatalog = (catalog: PlatformCatalog) => {
  modalities = catalog.modalities;
  requests = catalog.requests;
};

const fail = (status: number, code: string, field?: string, message = code): Out => ({ status, body: { code, message: code, changed: false, fields: field ? [{ field, message }] : [], traceId: "t" } });
const key = (s: string) => s.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const age = (v: number | null | undefined) => v == null || (v >= 0 && v <= 120);

function badLevel(levels: CatalogLevel[]): [string, string] | null {
  if (levels.length > 30) return ["levels", "no máximo 30 níveis"];
  const seen = new Set<string>();
  for (const [i, l] of levels.entries()) {
    const at = `levels[${i}].`;
    const name = l.name?.trim() ?? "";
    if (name.length < 1 || name.length > 40) return [`${at}name`, "de 1 a 40 caracteres"];
    if (seen.has(key(name))) return [`${at}name`, "nome repetido"];
    seen.add(key(name));
    if (!/^#[0-9A-Fa-f]{6}$/.test(l.color ?? "")) return [`${at}color`, "use o formato #RRGGBB"];
    if (!Number.isInteger(l.maxDegree) || l.maxDegree < 0 || l.maxDegree > 10) return [`${at}maxDegree`, "de 0 a 10"];
    if (!age(l.minAge)) return [`${at}minAge`, "de 0 a 120"];
    if (!age(l.maxAge)) return [`${at}maxAge`, "de 0 a 120"];
    if (l.minAge != null && l.maxAge != null && l.minAge > l.maxAge) return [`${at}minAge`, "maior que a idade máxima"];
  }
  return null;
}

export function platformCatalog(role: string | undefined, method: string, path: string, id: string | null, body: Record<string, unknown>): Out {
  if (role !== "OWNER") return fail(403, "FORBIDDEN");
  if (method === "GET") return { status: 200, body: { modalities: [...modalities].sort((a, b) => a.name.localeCompare(b.name)), requests } };
  if (path.endsWith("dismissal")) {
    if (!requests.some((r) => r.id === id)) return fail(404, "NOT_FOUND");
    requests = requests.filter((r) => r.id !== id);
    return { status: 204 };
  }
  if (method === "PUT") {
    if (!modalities.some((m) => m.id === id)) return fail(404, "NOT_FOUND");
    const levels = (body.levels ?? []) as CatalogLevel[];
    const bad = badLevel(levels);
    if (bad) return fail(400, "VALIDATION_ERROR", ...bad);
    modalities = modalities.map((m) => (m.id === id ? { ...m, levels: levels.map((l) => ({ ...l, name: l.name.trim() })) } : m));
    return { status: 204 };
  }
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (name.length < 2 || name.length > 60) return fail(400, "VALIDATION_ERROR", "name");
  const asked = body.requestId ? requests.find((r) => r.id === body.requestId) : null;
  if (asked === undefined) return fail(404, "NOT_FOUND");
  let found = modalities.find((m) => key(m.name) === key(name));
  if (found && !asked) return fail(400, "VALIDATION_ERROR", "name");
  if (!found) {
    found = { id: `00000000-0000-0000-0000-d0${String(++serial).padStart(10, "0")}`, name, organizations: 0, levels: [] };
    modalities = [...modalities, found];
  }
  const names = new Set([key(name), ...(asked ? [key(asked.name)] : [])]);
  requests = requests.filter((r) => !names.has(key(r.name)));
  return { status: 201, body: { id: found.id } };
}
