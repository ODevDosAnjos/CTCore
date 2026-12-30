import * as React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Arquivo: botão e texto do pt-BR.json; o `<input type="file">` real fica no DOM (rótulo, `accept`, erro). `className` soma ao alinhamento padrão (ex.: `justify-center`). */
export function FileField({ className, onChange, label, ...rest }: Omit<React.ComponentProps<"input">, "type" | "value"> & { /** Texto do botão no lugar de "Escolher arquivo". */ label?: string }) {
  const { t } = useTranslation();
  const ref = React.useRef<HTMLInputElement>(null);
  const [name, setName] = React.useState<string>();
  return (
    <div className={cn("flex flex-wrap items-center gap-3", className)}>
      <input
        {...rest}
        ref={ref}
        type="file"
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          setName(e.target.files?.[0]?.name);
          onChange?.(e);
        }}
      />
      <Button type="button" variant="outline" className="min-h-11" disabled={rest.disabled} onClick={() => ref.current?.click()}>
        {label ?? t("fields.file.choose")}
      </Button>
      <span className="text-sm text-muted-foreground">{name ?? t("fields.file.none")}</span>
    </div>
  );
}
