import { HttpResponse } from "msw";
import type { PendingGroup } from "@/features/organization/FunctionsTab";
import type { FunctionKey } from "@/features/permissions/types";
import type { Route } from "./handlers";

// RF-ORG-11 (RN-ORG-18): as funções da academia em memória, no formato do OpenAPI. O Dono muda, o Auxiliar consulta, o resto recebe 403.
const INITIAL: Record<FunctionKey, boolean> = { payables: true };
let enabled = { ...INITIAL };
let lastChange: { at: string; by: string | null } | null = null;
// Quem sabe o que fica pendente é o mock de cada função.
const pendingOf: Partial<Record<FunctionKey, () => PendingGroup[]>> = {};

export const setPending = (key: FunctionKey, pending: () => PendingGroup[]) => void (pendingOf[key] = pending);
/** Para os cenários de teste partirem de uma função desligada ou ligada. */
export const setMockFunction = (key: FunctionKey, on: boolean) => void (enabled[key] = on);
export const resetMockFunctions = () => {
  enabled = { ...INITIAL };
  lastChange = null;
};
export const mockFunctions = () => ({ ...enabled });

const error = (status: number, code: string, fields: { field: string; message: string }[] = []) =>
  HttpResponse.json({ code, message: "m", changed: false, fields, traceId: "mock" }, { status });
/** A recusa das rotas de uma função desligada; `null` quando ela está ligada. */
export const functionOff = (key: FunctionKey) => (enabled[key] ? null : error(403, "FUNCTION_DISABLED"));

export function functionRoutes(deps: { access: () => Response | null; role: () => string | undefined; actor: string }): Route[] {
  const view = () => ({ functions: (Object.keys(INITIAL) as FunctionKey[]).map((key) => ({ key, enabled: enabled[key] })), lastChange });
  const known = (key: unknown): key is FunctionKey => typeof key === "string" && Object.hasOwn(INITIAL, key);
  const owner = () => deps.access() ?? (deps.role() === "COORDINATOR" ? null : error(403, "FORBIDDEN"));
  return [
    { method: "get", path: "/organization/functions", resolver: () => deps.access() ?? HttpResponse.json(view()) },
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
