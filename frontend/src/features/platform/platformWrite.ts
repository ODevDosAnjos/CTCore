import type { TFunction } from "i18next";
import { api, ApiError } from "@/lib/api";

/** Erro de uma escrita do painel (RF-PNL-08): o texto da janela e, quando o servidor aponta um campo, o texto de cada campo. */
export class WriteError extends Error {
  constructor(
    message: string,
    public fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

/** Escreve e traduz o erro (`scope`: "notice", "note", "coupon", "catalog" ou "staff"); 400 com campo vira erro do campo, o resto vira o texto da janela. */
export async function writePlatform(t: TFunction, scope: "notice" | "note" | "coupon" | "catalog" | "staff", path: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<{ id?: string } | undefined> {
  const base = scope === "staff" ? "platform.team.errors" : scope === "coupon" ? "platform.coupons.errors" : scope === "catalog" ? "platform.catalog.errors" : `platform.notices.${scope}.errors`;
  const text = (key: string) => t(`${base}.${key}`);
  try {
    return await api<{ id?: string } | undefined>(path, { method, body });
  } catch (e) {
    if (!(e instanceof ApiError)) throw new WriteError(text("generic"));
    if (e.status === 400 && e.fields.length > 0) {
      const fields = Object.fromEntries(e.fields.map((f) => [f.field, text(f.field === "title" ? "headline" : f.field)]));
      throw new WriteError(text("generic"), fields);
    }
    throw new WriteError(text({ 403: "forbidden", 404: "notFound", 409: "conflict" }[e.status] ?? "generic"));
  }
}
