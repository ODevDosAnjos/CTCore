import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ReasonSelect } from "@/components/ReasonSelect";
import type { ReasonContext, ReasonValue } from "@/features/reasons/reasons";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { Popover } from "@/components/ui/popover";
import { SummaryBox } from "@/components/ui/summary-box";
import { Select } from "@/components/ui/field";
import { ApiError } from "@/lib/api";
import { scheduleText, type ClassChoice, type PlanChoice } from "./modalityDialogSummary";
import { useResource } from "./useStudentRecord";
import { ActionError } from "@/components/errors/ActionError";

export interface Choice {
  id: string;
  name: string;
  /** Opção visível mas não escolhível, com o motivo em `hint` (turma fora da faixa etária, RN-MAT-23). */
  disabled?: boolean;
  hint?: string;
}

// Turmas e planos ativos da unidade e da modalidade; unidade nula (ainda não escolhida) não pede nada.
export const useClassChoices = (unitId: string | null, modalityId: string) => useResource<{ items: ClassChoice[] }>(unitId ? `/classes?unitId=${unitId}&modalityId=${modalityId}&status=ACTIVE&size=100` : null);
export const usePlanChoices = (unitId: string | null, modalityId: string) => useResource<{ items: PlanChoice[] }>(unitId ? `/plans?unitId=${unitId}&modalityId=${modalityId}&status=ACTIVE&size=100` : null);

export function PickSelect({ label, value, onChange, options, error, blank, required, disabled }: { label: string; value: string; onChange: (v: string) => void; options: Choice[]; error?: string; blank?: string; required?: boolean; disabled?: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
        {required && (
          <span aria-hidden className="text-danger-foreground">
            {" "}*
          </span>
        )}
      </label>
      <Select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-erro` : undefined}
      >
        <option value="">{blank ?? t("students.record.enrollment.choose")}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id} disabled={o.disabled}>
            {o.hint ? `${o.name} · ${o.hint}` : o.name}
          </option>
        ))}
      </Select>
      {error && (
        <p id={`${id}-erro`} className="text-sm text-danger-foreground">
          {error}
        </p>
      )}
    </div>
  );
}

/** Linha somente leitura (Modalidade, Turma principal atual, De). */
export function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <span className="block text-sm font-medium">{label}</span>
      <div className="mt-1 min-h-11 rounded-md border border-input bg-surface-soft px-3 py-2.5 text-sm">{value}</div>
    </div>
  );
}

// Outros horários: as demais turmas da modalidade, marcadas uma a uma.
export function OtherClasses({ options, primary, value, onChange, error, popover }: { options: ClassChoice[]; primary: string; value: string[]; onChange: (v: string[]) => void; error?: string; popover?: boolean }) {
  const { t } = useTranslation();
  const rest = options.filter((o) => o.id !== primary);
  if (rest.length === 0) return null;
  const title = t("students.record.enrollment.otherClasses");
  const hint = <p className="text-xs text-muted-foreground">{t("students.record.enrollment.class.otherHint")}</p>;
  const boxes = rest.map((o) => (
    <label key={o.id} className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={value.includes(o.id)} onChange={(e) => onChange(e.target.checked ? [...value, o.id] : value.filter((x) => x !== o.id))} />
      {o.schedule?.length ? `${o.name} (${scheduleText(t, o.schedule)})` : o.name}
    </label>
  ));
  const fail = error && <p className="text-sm text-danger-foreground">{error}</p>;
  if (popover)
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{title}</span>
        <Popover
          label={title}
          trigger={(p) => (
            <Button type="button" variant="outline" className="min-h-11 w-full justify-start font-normal" {...p}>
              {value.length ? t("enrollmentWizard.modalities.othersCount", { count: value.length }) : t("students.record.enrollment.choose")}
            </Button>
          )}
        >
          {() => (
            <div className="flex flex-col gap-1">
              {hint}
              {boxes}
            </div>
          )}
        </Popover>
        {fail}
      </div>
    );
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="text-sm font-medium">{title}</legend>
      {hint}
      {boxes}
      {fail}
    </fieldset>
  );
}

// Estado combinado das leituras da janela: a pior vence.
export function combine(...r: { status: string; reload: () => void }[]): { state: "loading" | "forbidden" | "error" | "ready"; retry: () => void } {
  const s = r.map((x) => x.status);
  const state = s.includes("forbidden") ? "forbidden" : s.some((x) => x === "error" || x === "notFound") ? "error" : s.includes("loading") ? "loading" : "ready";
  return { state, retry: () => r.forEach((x) => x.reload()) };
}

/** Pedido do portal que a janela aprova ao aplicar (RN-MAT-16): o título leva o aluno e `onStale` roda quando outra pessoa já decidiu. */
export type DecisionRequest = { id: string; student: string; createdAt: string; onStale: () => void };

// Janela das três trocas: título, aviso de quando vale, opções carregadas (quatro estados) e o erro do servidor no campo ou no alto, sem fechar.
export function ModalityDialog({
  title,
  effect,
  state,
  retry,
  submitLabel,
  submitAriaLabel,
  canSubmit,
  work,
  onClose,
  onDone,
  errorPrefix = "students.record.enrollment.errors.",
  children,
  size,
  summary,
  reason,
  cancelLabel,
  cancelVariant = "ghost",
  fullOnMobile,
  submitVariant,
  footerNote,
  beforeSubmit,
  scrim,
  noSubmit,
  onError,
}: {
  title: string;
  effect?: string;
  state: "loading" | "forbidden" | "error" | "ready";
  retry?: () => void;
  submitLabel: string;
  /** Rótulo completo para leitor de tela quando o botão é curto (C2). */
  submitAriaLabel?: string;
  canSubmit: boolean;
  work: () => Promise<unknown>;
  onClose: () => void;
  onDone: () => void;
  /** Chaves pt-BR dos erros sem campo (por status e `generic`); o padrão é o das trocas de matrícula. */
  errorPrefix?: string;
  children: (errors: Record<string, string>) => ReactNode;
  /** Janela do canvas: Cancelar e a ação vão para o rodapé fixo da `Modal`. */
  size?: "sm" | "md";
  /** Bloco "Resumo" (setas), depois do corpo e antes do motivo. */
  summary?: string[];
  /** Campo "Motivo" ao fim do corpo; `optional` tira o asterisco. */
  reason?: { label: string; value: ReasonValue; onChange: (v: ReasonValue) => void; optional?: boolean; context?: ReasonContext };
  /** Texto do botão que fecha no rodapé (com `size`); o padrão é "Voltar". */
  cancelLabel?: string;
  /** Variante desse botão (com contorno nas janelas de benefício, R6). */
  cancelVariant?: "ghost" | "secondary";
  fullOnMobile?: boolean;
  /** Variante do botão de ação (vermelho cheio em Encerrar). */
  submitVariant?: "primary" | "dangerSolid";
  /** Texto à esquerda do rodapé (ex.: "Lançado por Carla"); só com `size`. */
  footerNote?: ReactNode;
  /** Chamado antes de gravar; devolvendo verdadeiro, a janela não grava (quem chamou abre outra confirmação). */
  beforeSubmit?: () => boolean;
  /** Fundo mais claro das janelas do canvas. */
  scrim?: "canvas";
  /** Aviso sem ação: no rodapé fica só o botão de fechar (com `cancelLabel`), em destaque ("Entendi"). */
  noSubmit?: boolean;
  /** Chamado com a falha do servidor, além de mostrá-la na janela (ex.: pedido já decidido, para recarregar a lista). */
  onError?: (failure: ApiError) => void;
}) {
  const { t, i18n } = useTranslation();
  const formId = useId();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState<ReactNode>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !canSubmit) return;
    if (beforeSubmit?.()) return;
    setBusy(true);
    setErrors({});
    setForm(undefined);
    try {
      await work();
      onDone();
      onClose();
    } catch (err) {
      const failure = err instanceof ApiError ? err : null;
      if (failure) onError?.(failure);
      if (failure?.fields.length) setErrors(Object.fromEntries(failure.fields.map((f) => [f.field.split(".").pop()!, f.message])));
      // Texto pelo código do erro, quando o prefixo tem um (ex.: PORTAL_REQUEST_DISABLED); senão pelo status.
      else {
        const key = [failure?.code, failure?.status].map((x) => `${errorPrefix}${x}`).find((x) => i18n.exists(x));
        setForm(key ? t(key) : <ActionError plain error={err} />);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      size={size}
      scrim={scrim}
      fullOnMobile={fullOnMobile}
      footer={
        size && state === "ready" ? (
          <>
            {footerNote && <span className="mr-auto self-center text-xs text-muted-foreground">{footerNote}</span>}
            <Button type="button" variant={noSubmit ? "primary" : cancelVariant} className="min-h-11" onClick={onClose}>
              {cancelLabel ?? t("common.back")}
            </Button>
            {!noSubmit && (
              <Button type="submit" form={formId} variant={submitVariant} className="min-h-11" loading={busy} disabled={!canSubmit} aria-label={submitAriaLabel}>
                {submitLabel}
              </Button>
            )}
          </>
        ) : undefined
      }
    >
      {state === "loading" && <LoadingState />}
      {state === "forbidden" && <ForbiddenState />}
      {state === "error" && retry && <ErrorState onRetry={retry} />}
      {state === "ready" && (
        <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-3">
          {effect && <p className="text-sm text-muted-foreground">{effect}</p>}
          {form && (
            <Banner tone="danger">
              {form}
            </Banner>
          )}
          {children(errors)}
          {summary && <SummaryBox label={t("students.record.enrollment.summaryLabel")} items={summary} />}
          {reason && <ReasonSelect context={reason.context ?? "CHANGE_ENROLLMENT"} label={reason.label} value={reason.value} onChange={reason.onChange} optional={reason.optional} error={errors.reason} textError={errors.reasonText} />}
          {!size && (
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" className="min-h-11" loading={busy} disabled={!canSubmit} aria-label={submitAriaLabel}>
                {submitLabel}
              </Button>
            </div>
          )}
        </form>
      )}
    </Modal>
  );
}
