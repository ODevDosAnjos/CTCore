import { useEffect, useRef, useState, type ClipboardEvent, type FocusEvent, type KeyboardEvent } from "react";
import { useQueries } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { formatMoney } from "@/components/fields/masks";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input, Select } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, sentence } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { queryClient } from "@/lib/queryClient";
import { useQueryScope } from "@/lib/useApiQuery";
import { ageText, ageWarnings, isConfirmed, type AgeConfirmation } from "../ageRange";
import type { ChargeForecast, ConfirmedCharges } from "../enrollment-wizard/types";
import { classLabel, type ClassChoice, type PlanChoice } from "../modalityDialogSummary";
import type { QuickRegistrationRow, QuickRowCheck } from "../types";
import { useResource } from "../useStudentRecord";
import {
  ageOn, COLUMNS, duplicateOfRow, emptyRow, isFilled, isMinorRow, matchOption, MAX_ROWS, parseBirth, pasteCells, rowErrors, toPayload, withValue,
  type Column, type ListColumn, type Option, type QuickRow,
} from "./quickRows";
import { useQuickRegistration } from "./useQuickRegistration";
import { ActionError } from "@/components/errors/ActionError";

const k = "students.quickRegistration.";
type ServerRow = { errors: Partial<Record<Column, string>>; duplicate?: QuickRowCheck["duplicate"]; ageWarning?: AgeConfirmation };
/** RN-MAT-26: o que a janela mostra antes de salvar, e o que vai na gravação. */
type Review = {
  sent: QuickRow[];
  payload: QuickRegistrationRow[];
  students: { row: number; name: string; charges: ChargeForecast["charges"] }[];
  confirmed: ConfirmedCharges;
  /** A gravação recusou: os números mudaram desde a janela anterior. */
  changed?: boolean;
};
const isList = (c: Column): c is ListColumn => c === "modalityId" || c === "classId" || c === "planId";

// RF-MAT-06: grade de cadastro na unidade escolhida. A lista de turmas e planos é pedida uma vez por modalidade, para todas as linhas.
export function QuickGrid({ unitId }: { unitId: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const toast = useToast();
  const quick = useQuickRegistration(unitId);
  const nextKey = useRef(1);
  const newKey = () => ++nextKey.current;
  const [rows, setRows] = useState<QuickRow[]>(() => [emptyRow(1)]);
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [server, setServer] = useState<Record<number, ServerRow>>({});
  const [overflow, setOverflow] = useState(false);
  const [saving, setSaving] = useState(false);
  const checking = useRef<Promise<unknown>>(Promise.resolve());
  const [failed, setFailed] = useState<"saveError" | "checkError">();
  const [failure, setFailure] = useState<unknown>(null);
  const [review, setReview] = useState<Review>();
  const latest = useRef(rows);
  const focusKey = useRef<number>(undefined);
  const table = useRef<HTMLTableElement>(null);
  const today = new Date();

  const offered = useResource<{ items: (Option & { offered: boolean })[] }>(`/units/${unitId}/modalities`);
  const modalities = (offered.data?.items ?? []).filter((m) => m.offered);
  const modalityOf = (r: QuickRow) => matchOption(r.modalityId, modalities)?.id;
  const used = [...new Set(rows.map(modalityOf).filter((id): id is string => Boolean(id)))];
  const scope = useQueryScope();
  const paths = used.flatMap((id) => ["classes", "plans"].map((kind) => `/${kind}?unitId=${unitId}&modalityId=${id}&status=ACTIVE&size=100`));
  const results = useQueries({ queries: paths.map((path) => ({ queryKey: [...scope, "get", path], queryFn: () => api<{ items: (ClassChoice | PlanChoice)[] }>(path) })) }, queryClient);
  const listOf = (kind: "classes" | "plans", id: string | undefined) => (id ? results[used.indexOf(id) * 2 + (kind === "plans" ? 1 : 0)]?.data?.items : undefined);

  const resolve = (r: QuickRow): Partial<Record<ListColumn, string>> => {
    const modalityId = modalityOf(r);
    return { modalityId, classId: matchOption(r.classId, listOf("classes", modalityId) ?? [])?.id, planId: matchOption(r.planId, listOf("plans", modalityId) ?? [])?.id };
  };
  const optionsOf = (c: ListColumn, modalityId: string | undefined) =>
    c === "modalityId"
      ? modalities.map((m) => ({ id: m.id, name: m.name }))
      : c === "classId"
        ? ((listOf("classes", modalityId) ?? []) as ClassChoice[]).map((x) => ({ id: x.id, name: classLabel(t, x) }))
        : (listOf("plans", modalityId) ?? []).map((x) => ({ id: x.id, name: x.name }));
  /** Turmas e planos da modalidade da linha ainda não chegaram: não dá para dizer que o nome colado não existe. */
  const pending = (r: QuickRow) => {
    const id = modalityOf(r);
    return Boolean(id && (r.classId || r.planId) && (!listOf("classes", id) || !listOf("plans", id)));
  };

  useEffect(() => {
    latest.current = rows;
  }, [rows]);

  useEffect(() => {
    if (focusKey.current === undefined) return;
    table.current?.querySelector<HTMLElement>(`[data-cell="${focusKey.current}:name"]`)?.focus();
    focusKey.current = undefined;
  }, [rows]);

  const touch = (keys: number[], columns: readonly Column[] = COLUMNS) =>
    setTouched((s) => new Set([...s, ...keys.flatMap((key) => columns.map((c) => `${key}:${c}`))]));

  // Conferência no servidor das linhas com nome e nascimento; resposta de linha que mudou no meio do caminho é ignorada.
  // `checking` guarda as que ainda não responderam: a gravação espera por elas, senão a conferência acha o aluno que a própria gravação criou.
  function check(list: QuickRow[]) {
    checking.current = Promise.all([checking.current, runCheck(list)]);
  }

  async function runCheck(list: QuickRow[]) {
    const ready = list.filter((r) => r.name.trim().length >= 2 && parseBirth(r.birthDate, today));
    if (!ready.length) return;
    try {
      const { rows: checks } = await quick.check(ready.map((r) => toPayload(r, resolve(r), today)));
      keep(ready, checks);
    } catch {
      setFailed("checkError");
    }
  }

  /** Guarda a resposta da conferência; a de linha que mudou no meio do caminho é ignorada. */
  function keep(sent: QuickRow[], checks: QuickRowCheck[]) {
    setFailed((f) => (f === "checkError" ? undefined : f));
    setServer((s) => {
      const next = { ...s };
      for (const c of checks) {
        const row = sent[c.index];
        if (latest.current.find((r) => r.key === row.key) !== row) continue;
        next[row.key] = { errors: Object.fromEntries(c.errors.map((e) => [e.field, sentence(e)])), duplicate: c.duplicate, ageWarning: c.ageWarning };
      }
      return next;
    });
  }

  const drop = (keys: number[]) => setServer((s) => Object.fromEntries(Object.entries(s).filter(([key]) => !keys.includes(Number(key)))));

  function change(row: QuickRow, column: Column, value: string) {
    setRows((all) => all.map((r) => (r.key === row.key ? withValue(r, column, value) : r)));
    drop([row.key]);
  }

  function addRow() {
    if (rows.length >= MAX_ROWS) return setOverflow(true);
    const row = emptyRow(newKey());
    focusKey.current = row.key;
    setRows([...rows, row]);
  }

  function paste(e: ClipboardEvent, index: number, column: Column) {
    const text = e.clipboardData.getData("text");
    if (!/[\t\n]/.test(text)) return;
    e.preventDefault();
    const result = pasteCells(rows, index, column, text, newKey);
    latest.current = result.rows;
    setRows(result.rows);
    setOverflow(result.overflow);
    touch(result.changed);
    drop(result.changed);
    check(result.rows.filter((r) => result.changed.includes(r.key)));
  }

  function leaveRow(e: FocusEvent<HTMLTableRowElement>, row: QuickRow) {
    if (e.currentTarget.contains(e.relatedTarget) || !isFilled(row)) return;
    touch([row.key]);
    if (!server[row.key]) check([row]);
  }

  function keyDown(e: KeyboardEvent, index: number, column: Column) {
    // Última célula habilitada da última linha (o vencimento; a marca quando é "Não"; a modalidade enquanto o resto está desabilitado): o Enter cria a próxima.
    const last = !modalityOf(rows[index]) ? "modalityId" : rows[index].alreadyTraining === "no" ? "alreadyTraining" : "nextDueOn";
    if (e.key !== "Enter" || index !== rows.length - 1 || column !== last) return;
    e.preventDefault();
    addRow();
  }

  const view = rows.map((row, index) => {
    const resolved = resolve(row);
    const client = rowErrors(row, resolved, today);
    const found = server[row.key];
    const sameAs = duplicateOfRow(rows, index, today);
    const duplicate = found?.duplicate;
    // RN-MAT-23: o aviso do servidor; enquanto ele não responde, o da idade calculada aqui.
    const birth = parseBirth(row.birthDate, today);
    const classes = (listOf("classes", resolved.modalityId) ?? []) as ClassChoice[];
    const ageWarning = found?.ageWarning ?? ageWarnings(birth ? ageOn(birth, today) : undefined, classes, resolved.classId ? [resolved.classId] : [])[0];
    const ageOk = !ageWarning || isConfirmed(ageWarning, row.ageConfirmation ? [row.ageConfirmation] : []);
    return { row, index, resolved, client, found, sameAs, duplicate, ageWarning, ageOk, filled: isFilled(row) };
  });
  const filled = view.filter((v) => v.filled);
  const canSave =
    !saving && filled.length > 0 &&
    filled.every((v) => !Object.keys(v.client).length && !Object.keys(v.found?.errors ?? {}).length && !pending(v.row) && v.ageOk && (v.row.confirmDuplicate || (!v.duplicate && v.sameAs === undefined)));

  async function save() {
    const sent = filled.map((v) => v.row);
    const payload = filled.map((v) => toPayload(v.row, v.resolved, today));
    setSaving(true);
    await checking.current;
    setFailed(undefined);
    // Sem matrícula no lote não nasce cobrança: grava direto. Com ela, a janela mostra o que vai nascer antes (RN-MAT-26).
    if (!payload.some((p) => p.modalityId)) return submit(sent, payload, { count: 0, totalCents: 0 });
    setReview(await summarize(sent, payload));
    setSaving(false);
  }

  /** Conferência do lote inteiro na hora de salvar; sem janela quando alguma linha mudou, tem erro ou falta uma confirmação (a grade mostra). */
  async function summarize(sent: QuickRow[], payload: QuickRegistrationRow[]): Promise<Review | undefined> {
    let checks: QuickRowCheck[];
    try {
      checks = (await quick.check(payload)).rows;
    } catch {
      setFailed("checkError");
      return;
    }
    if (sent.some((r) => latest.current.find((x) => x.key === r.key) !== r)) return;
    keep(sent, checks);
    touch(sent.map((r) => r.key));
    const blocked = checks.some((c) => {
      const row = sent[c.index];
      const age = c.ageWarning && !isConfirmed(c.ageWarning, row.ageConfirmation ? [row.ageConfirmation] : []);
      return c.errors.length > 0 || (c.duplicate && !row.confirmDuplicate) || age;
    });
    if (blocked) return;
    const students = payload.flatMap((p, i) =>
      p.modalityId ? [{ row: rows.indexOf(sent[i]) + 1, name: sent[i].name.trim(), charges: checks.find((c) => c.index === i)?.forecast?.charges ?? [] }] : [],
    );
    const charges = students.flatMap((x) => x.charges);
    return { sent, payload, students, confirmed: { count: charges.length, totalCents: charges.reduce((sum, c) => sum + c.amountCents, 0) } };
  }

  async function submit(sent: QuickRow[], payload: QuickRegistrationRow[], confirmed: ConfirmedCharges) {
    try {
      const done = await quick.save(payload, confirmed);
      toast.success(t(`${k}saved`, { count: done.created }));
      navigate("/alunos?seal=INCOMPLETE_REGISTRATION");
    } catch (e) {
      // RN-MAT-26: os números mudaram; a janela segue aberta com os de agora (lançar mantém a janela).
      if (e instanceof ApiError && e.code === "CHARGES_NOT_CONFIRMED") {
        const next = await summarize(sent, payload);
        if (next) {
          setReview({ ...next, changed: true });
          throw e;
        }
        setSaving(false);
        return;
      }
      const marked: Record<number, ServerRow> = {};
      // RN-MAT-23: faltar a confirmação da faixa etária não é erro da célula; a conferência abaixo traz o aviso.
      const age = e instanceof ApiError && e.code === "AGE_RANGE_NOT_CONFIRMED";
      for (const f of e instanceof ApiError && !age ? (e.fields ?? []) : []) {
        const [, i, column] = /^rows\[(\d+)\](?:\.(\w+))?$/.exec(f.field) ?? [];
        const row = sent[Number(i)];
        if (row && column) (marked[row.key] ??= { errors: {} }).errors[column as Column] = f.message;
      }
      setServer((s) => ({ ...s, ...marked }));
      touch(sent.map((r) => r.key));
      setFailure(e);
      setFailed("saveError");
      if (e instanceof ApiError && e.status === 409) check(sent);
      setSaving(false);
    }
  }

  /** "R$ 240,00 agora; R$ 160,00 com vencimento em 12/11/2026". */
  const chargesText = (charges: ChargeForecast["charges"]) =>
    charges.length === 0
      ? t(`${k}confirm.none`)
      : charges.map((c) => t(`${k}confirm.${c.bornOn ? "chargeLater" : "chargeNow"}`, { value: formatMoney(c.amountCents), date: formatDate(c.dueOn) })).join("; ");
  const charged = review?.students.flatMap((x) => x.charges) ?? [];
  const when = [
    { key: "now", items: charged.filter((c) => !c.bornOn) },
    { key: "later", items: charged.filter((c) => c.bornOn) },
  ].filter((x) => x.items.length > 0);

  if (offered.status === "forbidden" || results.some((r) => r.error instanceof ApiError && r.error.status === 403)) return <ForbiddenState />;
  if (offered.status === "error" || offered.status === "notFound") return <ErrorState onRetry={offered.reload} />;
  if (offered.status !== "ready") return <LoadingState />;
  const listFailed = results.filter((r) => r.isError);

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">{t(`${k}hint`)}</p>
      {listFailed.length > 0 && <ErrorState onRetry={() => listFailed.forEach((r) => void r.refetch())} />}
      {overflow && <Banner tone="warn">{t(`${k}overflow`)}</Banner>}
      {failed === "saveError" ? <ActionError error={failure} /> : failed && <Banner tone="danger">{t(`${k}${failed}`)}</Banner>}
      <div className="overflow-x-auto">
        <table ref={table} className="border-collapse text-left text-sm">
          <caption className="sr-only">{t(`${k}grid`)}</caption>
          <thead>
            <tr>
              {COLUMNS.map((c, i) => (
                <th key={c} scope="col" className={i === 0 ? "sticky left-0 z-10 bg-surface-soft p-1" : "p-1"}>
                  {t(`${k}columns.${c}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map(({ row, index, resolved, client, found, sameAs, duplicate, ageWarning, ageOk, filled: inUse }) => {
              const n = index + 1;
              const minor = isMinorRow(row, today);
              const errorOf = (c: Column) => {
                if (!inUse || !touched.has(`${row.key}:${c}`) || (isList(c) && pending(row))) return undefined;
                const code = client[c];
                return code ? t(`${k}errors.${code}`, { value: row[c] }) : found?.errors[c];
              };
              const showDuplicate = duplicate || (sameAs !== undefined && (touched.has(`${row.key}:name`) || touched.has(`${row.key}:birthDate`)));
              return (
                <tr key={row.key} onBlur={(e) => leaveRow(e, row)} aria-label={t(`${k}row`, { row: n })}>
                  {COLUMNS.map((c, i) => {
                    const error = errorOf(c);
                    const id = `quick-${row.key}-${c}`;
                    const control = {
                      "data-cell": `${row.key}:${c}`,
                      "aria-label": t(`${k}cell`, { column: t(`${k}columns.${c}`), row: n }),
                      "aria-invalid": error ? true : undefined,
                      "aria-describedby": error ? `${id}-erro` : undefined,
                      onPaste: (e: ClipboardEvent) => paste(e, index, c),
                      onKeyDown: (e: KeyboardEvent) => keyDown(e, index, c),
                      onBlur: () => touch([row.key], [c]),
                    };
                    return (
                      <td key={c} className={i === 0 ? "sticky left-0 z-10 min-w-44 bg-card p-1 align-top" : "min-w-40 p-1 align-top"}>
                        {c === "alreadyTraining" ? (
                          <Select {...control} value={resolved.modalityId ? row[c] : "-"} disabled={!resolved.modalityId} onChange={(e) => change(row, c, e.target.value)}>
                            {!resolved.modalityId && <option value="-">{t(`${k}choose`)}</option>}
                            {resolved.modalityId && row[c] !== "" && row[c] !== "no" && (
                              <option value={row[c]} disabled>
                                {row[c]}
                              </option>
                            )}
                            <option value="">{t(`${k}yes`)}</option>
                            <option value="no">{t(`${k}no`)}</option>
                          </Select>
                        ) : isList(c) ? (
                          <Select {...control} value={resolved[c] ?? ""} disabled={c !== "modalityId" && !resolved.modalityId} onChange={(e) => change(row, c, e.target.value)}>
                            <option value="">{t(`${k}choose`)}</option>
                            {optionsOf(c, resolved.modalityId).map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.name}
                              </option>
                            ))}
                          </Select>
                        ) : (
                          <Input
                            {...control}
                            value={row[c]}
                            disabled={((c === "guardianName" || c === "guardianPhone") && !minor) || (c === "nextDueOn" && (!resolved.modalityId || row.alreadyTraining === "no"))}
                            inputMode={c === "birthDate" || c === "phone" || c === "guardianPhone" || c === "nextDueOn" ? "numeric" : c === "email" ? "email" : undefined}
                            autoComplete="off"
                            onChange={(e) => change(row, c, e.target.value)}
                          />
                        )}
                        {error && (
                          <p id={`${id}-erro`} className="text-xs text-danger-foreground">
                            {error}
                          </p>
                        )}
                        {c === "classId" && ageWarning && (
                          <div className="mt-1 flex flex-col text-xs">
                            <p>{ageText(t, ageWarning)}</p>
                            <Checkbox
                              label={t("students.ageRange.accept")}
                              checked={ageOk}
                              onChange={(e) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, ageConfirmation: e.target.checked ? ageWarning : undefined } : r)))}
                            />
                          </div>
                        )}
                        {c === "name" && showDuplicate && (
                          <div className="mt-1 flex flex-col text-xs">
                            <p>{duplicate ? t(`${k}duplicate`, { name: duplicate.name }) : t(`${k}duplicateRow`, { row: sameAs! + 1 })}</p>
                            <Checkbox
                              label={t(`${k}confirmDuplicate`)}
                              checked={row.confirmDuplicate}
                              onChange={(e) => setRows((all) => all.map((r) => (r.key === row.key ? { ...r, confirmDuplicate: e.target.checked } : r)))}
                            />
                          </div>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-2">
        {/* Sem tirar o foco da célula ao apertar: o erro que surge ao sair dela desceria o botão no meio do clique, e o clique se perderia. */}
        <Button type="button" variant="secondary" onMouseDown={(e) => e.preventDefault()} onClick={addRow}>
          {t(`${k}add`)}
        </Button>
        <Button type="button" disabled={!canSave} onClick={() => void save()}>
          {t(`${k}save`, { count: filled.length })}
        </Button>
      </div>
      {review && (
        <ConfirmDialog
          open
          onOpenChange={(open) => {
            if (!open) setReview(undefined);
          }}
          title={t(`${k}confirm.title`)}
          summary={t(`${k}confirm.total`, { count: review.confirmed.count, value: formatMoney(review.confirmed.totalCents) })}
          summaryLabel={t(`${k}confirm.list`)}
          summaryItems={review.students.map((x) => t(`${k}confirm.item`, { row: x.row, name: x.name, charges: chargesText(x.charges) }))}
          confirmLabel={t(`${k}confirm.button`, { count: review.sent.length })}
          onConfirm={() => submit(review.sent, review.payload, review.confirmed)}
        >
          {when.map((x) => (
            <p key={x.key}>{t(`${k}confirm.${x.key}`, { count: x.items.length, value: formatMoney(x.items.reduce((sum, c) => sum + c.amountCents, 0)) })}</p>
          ))}
          {review.changed && <Banner tone="warn">{t(`${k}confirm.changed`)}</Banner>}
        </ConfirmDialog>
      )}
    </div>
  );
}
