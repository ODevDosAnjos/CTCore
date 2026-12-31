import { HttpResponse } from "msw";
import type { PendingGroup } from "@/features/organization/FunctionsTab";
import type { FunctionKey } from "@/features/permissions/types";
import type { Route } from "./handlers";

// RF-ORG-11 (RN-ORG-18): as funções da academia em memória, no formato do OpenAPI. O Dono muda, o Auxiliar consulta, o resto recebe 403.
// O bloqueio por atraso e a pausa vêm ligados no mock, para as telas os mostrarem; na academia de verdade eles nascem desligados.
const INITIAL: Record<FunctionKey, boolean> = { pause: true, "overdue-block": true, payables: true };
const INITIAL_BLOCK = { days: 30, stopped: false };
let block = { ...INITIAL_BLOCK };
let enabled = { ...INITIAL };
let lastChange: { at: string; by: string | null } | null = null;
// Quem sabe o que fica pendente é o mock de cada função.
const pendingOf: Partial<Record<FunctionKey, () => PendingGroup[]>> = {
  "overdue-block": () => [
    { kind: "BLOCKED_STUDENTS", count: 2, amountCents: null, items: [] },
    { kind: "WARNED_STUDENTS", count: 1, amountCents: null, items: [] },
    { kind: "UNPAID_STUDENTS", count: 3, amountCents: null, items: [] },
  ],
};
/** O bloqueio ligado, mas parado pela conta de recebimento desconectada. */
export const setMockBlockStopped = (stopped: boolean) => void (block.stopped = stopped);

export const setPending = (key: FunctionKey, pending: () => PendingGroup[]) => void (pendingOf[key] = pending);
/** Para os cenários de teste partirem de uma função desligada ou ligada. */
export const setMockFunction = (key: FunctionKey, on: boolean) => void (enabled[key] = on);
export const resetMockFunctions = () => {
  enabled = { ...INITIAL };
  block = { ...INITIAL_BLOCK };
  lastChange = null;
};
export const mockFunctions = () => ({ ...enabled });

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });
/** A recusa das rotas de uma função desligada; `null` quando ela está ligada. */
export const functionOff = (key: FunctionKey) => (enabled[key] ? null : error(403, "FUNCTION_DISABLED"));

export function functionRoutes(deps: { access: () => Response | null; role: () => string | undefined; actor: string }): Route[] {
  const extra = (key: FunctionKey) => (key === "overdue-block" ? { days: block.days, ...(block.stopped ? { stopped: "ACCOUNT_DISCONNECTED" } : {}) } : {});
  const view = () => ({ functions: (Object.keys(INITIAL) as FunctionKey[]).map((key) => ({ key, enabled: enabled[key], ...extra(key) })), lastChange });
  const range = (days: unknown): days is number => typeof days === "number" && Number.isInteger(days) && days >= 15 && days <= 90;
  const badDays = () => error(400, "VALIDATION_ERROR", [{ field: "days", message: "use um valor de 15 a 90" }]);
  const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const known = (key: unknown): key is FunctionKey => typeof key === "string" && Object.hasOwn(INITIAL, key);
  const owner = () => deps.access() ?? (deps.role() === "COORDINATOR" ? null : error(403, "FORBIDDEN"));
  return [
    { method: "get", path: "/organization/functions", resolver: () => deps.access() ?? HttpResponse.json(view()) },
    {
      method: "get",
      path: "/organization/functions/overdue-block/preview",
      resolver: ({ request }) => {
        const denied = owner();
        if (denied) return denied;
        const raw = new URL(request.url).searchParams.get("days");
        if (!range(raw === null ? null : Number(raw))) return badDays();
        return HttpResponse.json({
          warnOn: day(1),
          blockOn: day(6),
          count: 7,
          withoutContact: 1,
          items: ["Caio Nunes", "Lara Prado", "Otávio Reis", "Nina Farias", "Igor Salles"].map((label, i) => ({
            id: `00000000-0000-0000-0000-0000000012${75 + i}`,
            label,
            date: day(-60 + i * 7),
            amountCents: 18000,
          })),
        });
      },
    },
    {
      method: "put",
      path: "/organization/functions/overdue-block/days",
      resolver: async ({ request }) => {
        const denied = owner();
        if (denied) return denied;
        const body = (await request.json()) as { days?: unknown };
        if (!range(body.days)) return badDays();
        if (block.days !== body.days) {
          block.days = body.days;
          lastChange = { at: new Date().toISOString(), by: deps.actor };
        }
        return HttpResponse.json(view());
      },
    },
    {
      method: "get",
      path: "/organization/functions/{key}/pending",
      resolver: ({ params }) => {
        const denied = owner();
        if (denied) return denied;
        const { key } = params;
        return known(key) ? HttpResponse.json({ groups: pendingOf[key]?.() ?? [] }) : error(404, "NOT_FOUND");
      },
    },
    {
      method: "put",
      path: "/organization/functions/{key}",
      resolver: async ({ request, params }) => {
        const denied = owner();
        if (denied) return denied;
        const { key } = params;
        if (!known(key)) return error(404, "NOT_FOUND");
        const body = (await request.json()) as { enabled?: unknown };
        if (typeof body.enabled !== "boolean") return error(400, "VALIDATION_ERROR", [{ field: "enabled", message: "obrigatório (verdadeiro ou falso)" }]);
        if (enabled[key] !== body.enabled) {
          enabled[key] = body.enabled;
          lastChange = { at: new Date().toISOString(), by: deps.actor };
        }
        return HttpResponse.json(view());
      },
    },
  ];
}
