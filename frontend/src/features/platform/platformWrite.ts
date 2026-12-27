import { createElement, type ReactNode } from "react";
import type { TFunction } from "i18next";
import { api, ApiError } from "@/lib/api";
import { ActionError } from "@/components/errors/ActionError";

/** Erro de uma escrita do painel (RF-PNL-08): o texto da janela e, quando o servidor aponta um campo, o texto de cada campo. */
export class WriteError extends Error {
  constructor(
    message: string,
    public fields: Record<string, string> = {},
    /** O que a tela mostra: o texto, ou o aviso padrão (com código de rastreio) na falha sem texto próprio. */
    public failure: ReactNode = message,
  ) {
    super(message);
  }
}

/** Escreve e traduz o erro (`scope`: "notice", "note", "coupon", "price", "catalog", "staff" ou "document"); 400 com campo vira erro do campo, o resto vira o texto da janela. */
export async function writePlatform(t: TFunction, scope: "notice" | "note" | "coupon" | "price" | "catalog" | "staff" | "document", path: string, method: "POST" | "PUT" | "DELETE", body?: unknown): Promise<{ id?: string } | undefined> {
  const base = scope === "document" ? "platform.documents.errors" : scope === "staff" ? "platform.team.errors" : scope === "coupon" ? "platform.coupons.errors" : scope === "price" ? "platform.prices.errors" : scope === "catalog" ? "platform.catalog.errors" : `platform.notices.${scope}.errors`;
  const text = (key: string) => t(`${base}.${key}`);
  try {
    return await api<{ id?: string } | undefined>(path, { method, body });
  } catch (e) {
    const unexpected = () => new WriteError(text("generic"), {}, createElement(ActionError, { plain: true, error: e }));
    if (!(e instanceof ApiError)) throw unexpected();
    if (e.status === 400 && e.fields.length > 0) {
      const fields = Object.fromEntries(e.fields.map((f) => [f.field, text(f.field === "title" ? "headline" : f.field)]));
      throw new WriteError(text("generic"), fields);
    }
    const known = { 403: "forbidden", 404: "notFound", 409: "conflict" }[e.status];
    throw known ? new WriteError(text(known)) : unexpected();
  }
}
