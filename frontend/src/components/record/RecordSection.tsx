import type { ReactNode } from "react";
import { Card } from "@/components/Card";

/** Cartão do Resumo da ficha: todos iguais, com título h2 (R5 das regras de tela). */
export function RecordSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card heading="h2" title={title}>
      {children}
    </Card>
  );
}

/** Lista de rótulo e valor dentro de um cartão. */
export function RecordFields({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>;
}

export function RecordField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm">{children}</dd>
    </div>
  );
}
