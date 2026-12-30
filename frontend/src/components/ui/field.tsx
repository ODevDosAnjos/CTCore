import * as React from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

export type ControlProps = {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
};

/** Liga rótulo, dica e erro ao controle; o controle recebe as props prontas. */
export function Field({
  id: fixedId,
  label,
  required,
  hint,
  error,
  alertError,
  hideLabel,
  className,
  children,
}: {
  /** Id fixo do controle, quando um teste ou link depende dele. */
  id?: string;
  label: string;
  required?: boolean;
  hint?: string;
  error?: string;
  /** Anuncia o erro na hora (role alert). */
  alertError?: boolean;
  /** Rótulo só para leitor de tela (o canvas não mostra rótulo, como nas caixas de código). */
  hideLabel?: boolean;
  className?: string;
  children: (control: ControlProps) => React.ReactNode;
}) {
  const generated = React.useId();
  const id = fixedId ?? generated;
  const describedBy = [hint && `${id}-dica`, error && `${id}-erro`].filter(Boolean).join(" ");
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={id} className={cn("text-sm font-medium", hideLabel && "sr-only")}>
        {label}
        {required && <span aria-hidden> *</span>}
      </label>
      {children({
        id,
        "aria-describedby": describedBy || undefined,
        "aria-invalid": error ? true : undefined,
        "aria-required": required ? true : undefined,
      })}
      {hint && (
        <p id={`${id}-dica`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-erro`} role={alertError ? "alert" : undefined} className="text-xs text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

const CONTROL =
  "[color-scheme:light] dark:[color-scheme:dark] w-full rounded-md border border-input bg-card px-3 text-sm text-foreground placeholder:text-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-danger-foreground disabled:opacity-50";

/** `suffix` põe a unidade ("%", "dias") ou um indicador dentro do campo, à direita; `action` põe ali um controle clicável (Mostrar/Ocultar); `muted` apaga o fundo do campo só de leitura. */
export function Input({ className, suffix, action, muted, ...rest }: React.ComponentProps<"input"> & { suffix?: React.ReactNode; action?: React.ReactNode; muted?: boolean }) {
  const control = <input {...rest} className={cn(CONTROL, "h-10", suffix ? "pr-14" : undefined, action ? "pr-20" : undefined, muted && "bg-muted", className)} />;
  if (action)
    return (
      <span className="relative flex">
        {control}
        <span className="absolute inset-y-0 right-0 flex">{action}</span>
      </span>
    );
  if (!suffix) return control;
  return (
    <span className="relative block">
      {control}
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">{suffix}</span>
    </span>
  );
}

export function Select({ className, ...rest }: React.ComponentProps<"select">) {
  return <select {...rest} className={cn(CONTROL, "h-10", className)} />;
}

/** Com `maxLength`, mostra o contador usados/máximo. `embedded`: sem borda nem canto, para ficar dentro de um quadro que já os tem (editor de texto). */
export function Textarea({ className, maxLength, onChange, embedded, ...rest }: React.ComponentProps<"textarea"> & { embedded?: boolean }) {
  const { t } = useTranslation();
  const [typed, setTyped] = React.useState(String(rest.value ?? rest.defaultValue ?? "").length);
  const used = rest.value === undefined ? typed : String(rest.value).length;
  return (
    <div className="flex flex-col gap-1">
      <textarea
        {...rest}
        maxLength={maxLength}
        className={cn(CONTROL, "min-h-24 py-2", embedded && "rounded-none border-0 py-3", className)}
        onChange={(e) => {
          setTyped(e.target.value.length);
          onChange?.(e);
        }}
      />
      {maxLength !== undefined && (
        <p className="text-right text-xs text-muted-foreground">{t("ui.counter", { used, max: maxLength })}</p>
      )}
    </div>
  );
}
