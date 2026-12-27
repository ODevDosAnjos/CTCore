import { Banner } from "@/components/ui/banner";

/** Erros de uma ação em lote (`lista[n]`): o servidor diz o nome e o motivo, e nada é gravado. */
export function BatchErrors({ errors }: { errors: Record<string, string> }) {
  const messages = Object.entries(errors).filter(([field]) => field.includes("[")).map(([, message]) => message);
  if (messages.length === 0) return null;
  return <Banner tone="danger">{messages.join(" · ")}</Banner>;
}
