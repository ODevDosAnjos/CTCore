import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const BOX = "rounded-card border bg-card text-card-foreground";
const PADDING = { default: "p-4", compact: "px-4 py-3", none: "p-0" };
/** `compact`: cartão de grade; `none`: o conteúdo encosta na borda (tabela). */
type Padding = keyof typeof PADDING;

type Heading = "h2" | "h3";

/** Título de cartão do canvas do portal: fonte de texto, sem o condensado dos títulos de página. */
export const CARD_TITLE = "font-sans tracking-normal";

/** Cartão com título e ação à direita; o título nomeia a região. */
export function Section({
  title,
  action,
  children,
  className,
  heading: H = "h3",
  titleClassName,
  labelledBy,
  padding = "default",
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Nível do título; h3 por padrão, h2 quando o título da tela é um h1. */
  heading?: Heading;
  /** Troca o tamanho do título (o canvas usa título grande nos cartões do Início do portal). */
  titleClassName?: string;
  /** Id de outro título que completa o nome da região, quando o mesmo cartão se repete (um bloco por filho). */
  labelledBy?: string;
  padding?: Padding;
}) {
  const id = useId();
  return (
    <section aria-labelledby={labelledBy ? `${id} ${labelledBy}` : id} className={cn(BOX, PADDING[padding], className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <H id={id} className={cn("text-base font-semibold", titleClassName)}>
          {title}
        </H>
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
      </div>
      <div className="mt-2">{children}</div>
    </section>
  );
}

/** Sem título, só o contêiner; com título, é uma `Section` (`actions` é o nome antigo de `action`). */
export function Card({
  title,
  actions,
  children,
  className,
  heading,
  titleClassName,
  labelledBy,
  padding = "default",
}: {
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  heading?: Heading;
  titleClassName?: string;
  labelledBy?: string;
  padding?: Padding;
}) {
  if (title === undefined) return <div className={cn(BOX, PADDING[padding], className)}>{children}</div>;
  return (
    <Section title={title} action={actions} className={className} heading={heading} titleClassName={titleClassName} labelledBy={labelledBy} padding={padding}>
      {children}
    </Section>
  );
}

// Uma coluna a 360 px, mais colunas conforme a largura (RNF-27).
export function CardGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}
