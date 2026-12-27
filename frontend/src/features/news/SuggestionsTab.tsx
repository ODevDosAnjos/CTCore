import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Card, Section } from "@/components/Card";
import { CanvasPagination } from "@/components/query/Pagination";
import { useQueryParams } from "@/components/query/useQueryParams";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { SUGGESTION_AREAS, SUGGESTION_MAX, cleanSuggestionText } from "./suggestionFormat";
import { sendSuggestion, useSuggestions } from "./useSuggestions";
import { ActionError } from "@/components/errors/ActionError";

// RF-AJU-06: formulário (área e texto) e a lista das próprias sugestões com a situação. O texto é sempre exibido como texto.
export function SuggestionsTab() {
  const { t } = useTranslation();
  const toast = useToast();
  const params = useQueryParams();
  const page = Math.max(1, Number(params.get("pagina")) || 1);
  const size = [25, 50, 100].includes(Number(params.get("tamanho"))) ? Number(params.get("tamanho")) : 25;
  const list = useSuggestions(page, size);
  const [area, setArea] = useState("");
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<{ area?: string; text?: string }>({});
  const [failure, setFailure] = useState<ReactNode>(null);
  const [sending, setSending] = useState(false);
  const k = "news.suggestions.";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const clean = cleanSuggestionText(text);
    const next = { area: area ? undefined : t(`${k}areaRequired`), text: clean ? undefined : t(`${k}textInvalid`) };
    setProblem(next);
    setFailure(null);
    if (next.area || next.text || !clean) return;
    setSending(true);
    try {
      await sendSuggestion({ area, text: clean });
      setArea("");
      setText("");
      toast.success(t(`${k}sent`));
      if (page !== 1) params.set({ pagina: "" });
      await list.refetch();
    } catch (err) {
      setFailure(err instanceof ApiError && err.status === 409 ? t(`${k}limit`) : <ActionError plain error={err} />);
    } finally {
      setSending(false);
    }
  }

  const forbidden = list.error instanceof ApiError && list.error.status === 403;
  let body;
  if (forbidden) body = <ForbiddenState variant="card" />;
  else if (list.isError) body = <ErrorState variant="card" onRetry={() => void list.refetch()} />;
  else if (!list.data) body = <LoadingState variant="card" />;
  else if (list.data.total === 0) body = <EmptyState variant="card" title={t(`${k}empty.title`)} text={t(`${k}empty.text`)} />;
  else {
    const pages = Math.max(1, Math.ceil(list.data.total / size));
    body = (
      <>
        <ul className="flex flex-col gap-3">
          {list.data.items.map((s) => (
            <li key={s.id}>
              <Card>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-sans text-base font-semibold">{t(`menu.groups.${s.area}`)}</h3>
                  <StatusBadge status={s.status} label={t(`${k}status.${s.status}`)} />
                </div>
                <p className="text-xs text-muted-foreground">{formatDate(s.createdAt)}</p>
                <p className="mt-1 whitespace-pre-line break-words text-sm">{s.text}</p>
              </Card>
            </li>
          ))}
        </ul>
        <CanvasPagination page={page} pages={pages} total={list.data.total} size={size} onPage={(p) => params.set({ pagina: p === 1 ? "" : String(p) })} onSize={(s) => params.set({ tamanho: s === 25 ? "" : String(s) })} />
      </>
    );
  }

  if (forbidden) return body;
  return (
    <div className="flex flex-col gap-4">
      <Section title={t(`${k}formTitle`)} heading="h2">
        <form noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{t(`${k}formText`)}</p>
          <Field label={t(`${k}area`)} required error={problem.area}>
            {(c) => (
              <Select {...c} value={area} onChange={(e) => setArea(e.target.value)}>
                <option value="">{t(`${k}areaPlaceholder`)}</option>
                {SUGGESTION_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {t(`menu.groups.${a}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t(`${k}text`)} required hint={t(`${k}textHint`)} error={problem.text}>
            {(c) => <Textarea {...c} value={text} maxLength={SUGGESTION_MAX} onChange={(e) => setText(e.target.value)} />}
          </Field>
          {failure && (
            <div role="alert" className="text-sm text-danger-foreground">
              {failure}
            </div>
          )}
          <div>
            <Button type="submit" loading={sending}>
              {t(`${k}submit`)}
            </Button>
          </div>
        </form>
      </Section>
      <section aria-label={t(`${k}listTitle`)} className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-semibold">{t(`${k}listTitle`)}</h2>
        {body}
      </section>
    </div>
  );
}
