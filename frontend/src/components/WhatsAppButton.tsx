import { normalizePhone } from "@/components/fields/masks";
import { Button } from "@/components/ui/button";

/** RNF-42: o único componente que abre a conversa no WhatsApp, com a mensagem pronta (link `wa.me`, sem API). Sem telefone, nada aparece. */
export function WhatsAppButton({ phone, message, label }: { phone: string | null; message: string; label: string }) {
  if (!phone) return null;
  return (
    <Button asChild variant="secondary" className="min-h-11">
      <a href={`https://wa.me/55${normalizePhone(phone)}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
        {label}
      </a>
    </Button>
  );
}
