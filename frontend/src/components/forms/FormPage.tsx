import { useState, type ReactNode } from "react";
import { Section } from "@/components/Card";
import { FormFooter } from "@/components/ui/form-footer";
import { Button } from "@/components/ui/button";

/** Modelo Formulário (RNF-59, R11): os blocos e, fixos embaixo, Cancelar e a ação principal. `busy`: a gravação em curso, na tela sem `<form>`. */
export function FormPage({ children, footer, busy }: { children: ReactNode; footer: ReactNode; busy?: boolean }) {
  return (
    <div className="flex flex-col gap-4" aria-busy={busy}>
      {children}
      <FormFooter>{footer}</FormFooter>
    </div>
  );
}

/** Cartão de um bloco do formulário de página (issue 954): todos iguais, com título; os campos nunca ficam soltos na página. */
export function FormCard({ title, children, heading = "h2" }: { title: string; children: ReactNode; heading?: "h2" | "h3" }) {
  return (
    <Section title={title} heading={heading}>
      <div className="flex flex-col gap-4">{children}</div>
    </Section>
  );
}

/**
 * Bloco que só aparece quando o anterior está válido (`open`). Depois de mostrado não some: se o anterior voltar a ficar
 * inválido, o bloco continua e o envio segue exigindo tudo válido.
 */
export function FormBlock({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  return (
    <div aria-live="polite" className="flex flex-col gap-4">
      {shown && children}
    </div>
  );
}

/** Campo ou bloco opcional recolhido atrás de um botão; abre já aberto quando há dado (`defaultOpen`) e o botão some. */
export function OptionalBlock({ label, defaultOpen = false, children }: { label: string; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  if (open) return <>{children}</>;
  return (
    <div>
      <Button type="button" variant="outline" className="min-h-11" onClick={() => setOpen(true)}>
        {label}
      </Button>
    </div>
  );
}
