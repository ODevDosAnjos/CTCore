import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";
import { useReadOnly } from "@/features/subscription/ReadOnlyContext";

// Altura visual do canvas (32/40/48 px); o alvo de toque de 44 px (RNF-20, D2) vem da área
// invisível do `after:`, que cresce até 44 px quando o botão é menor.
export const buttonVariants = cva(
  "relative inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer rounded-md text-sm font-medium transition duration-150 motion-safe:active:scale-[0.98] after:absolute after:left-1/2 after:top-1/2 after:h-full after:min-h-11 after:w-full after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-disabled:cursor-not-allowed motion-safe:aria-disabled:active:scale-100 motion-safe:disabled:active:scale-100 aria-disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        secondary: "border border-input bg-card text-foreground hover:bg-surface-soft active:bg-accent",
        ghost: "text-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent/70",
        // O "Voltar" do portal no celular: o ghost com o texto apagado.
        ghostMuted: "text-muted-foreground hover:bg-accent hover:text-accent-foreground active:bg-accent/70",
        danger: "border border-danger-foreground/40 bg-card text-danger-foreground hover:bg-danger active:bg-danger/80",
        dangerSolid: "bg-destructive text-destructive-foreground hover:bg-destructive/90 active:bg-destructive/80",
        accent: "bg-brand text-destructive-foreground hover:bg-brand/90 active:bg-brand/80",
        // Nomes antigos (D1): continuam aceitos com o visual novo.
        default: "bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80",
        outline: "border border-input bg-card text-foreground hover:bg-surface-soft active:bg-accent",
      },
      size: {
        sm: "h-8 px-3",
        md: "h-10 px-4",
        lg: "h-12 px-6 text-base",
        default: "h-10 px-4",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ComponentProps<"button">, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** Ícone antes do texto. */
  icon?: React.ReactNode;
  /** Sem clique, `aria-busy` e indicador anunciado. */
  loading?: boolean;
  /** Com `disabled`, mantém o botão focável e explica o motivo. */
  disabledReason?: string;
  /** Botão que cria ou altera dado: em Somente leitura da assinatura (RF-ASS-05) fica desabilitado com o motivo. Sem a propriedade, vale `type="submit"`; `false` libera. */
  writes?: boolean;
}

export function Button({
  className,
  variant,
  size,
  asChild = false,
  icon,
  loading,
  disabledReason,
  writes,
  children,
  onClick,
  disabled,
  ...rest
}: ButtonProps) {
  const { t } = useTranslation();
  const reasonId = React.useId();
  const readOnly = useReadOnly();
  const classes = cn(buttonVariants({ variant, size, className }));
  if (asChild) {
    return (
      <Slot className={classes} onClick={onClick} {...rest}>
        {children}
      </Slot>
    );
  }
  const locked = !!readOnly && !disabled && (writes ?? rest.type === "submit");
  const reason = locked ? (typeof readOnly === "string" ? readOnly : t("subscription.readOnly.reason")) : disabledReason;
  const explained = Boolean((disabled || locked) && reason);
  const blocked = Boolean(loading) || explained;
  return (
    <button
      {...rest}
      className={classes}
      disabled={explained ? undefined : disabled || locked}
      aria-disabled={blocked || undefined}
      aria-busy={loading || undefined}
      aria-describedby={explained ? reasonId : rest["aria-describedby"]}
      title={explained ? reason : rest.title}
      onClick={blocked ? (e) => e.preventDefault() : onClick}
    >
      {loading ? <Loader2 aria-hidden className="animate-spin" /> : icon}
      {loading && <span className="sr-only">{t("ui.loading")}</span>}
      {children}
      {explained && (
        <span id={reasonId} className="sr-only">
          {reason}
        </span>
      )}
    </button>
  );
}
