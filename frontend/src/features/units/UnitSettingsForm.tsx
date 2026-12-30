import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CircleAlert } from "lucide-react";
import { EditConflictDialog, type Difference } from "@/components/EditConflictDialog";
import { LastChange } from "@/components/LastChange";
import { isValidCnpj, isValidPhone, onlyDigits } from "@/components/fields/masks";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useEditConflict } from "@/lib/useEditConflict";
import { UnitDataTab } from "./UnitDataTab";
import { UnitPaymentsTab } from "./UnitPaymentsTab";
import { UnitRemindersTab } from "./UnitRemindersTab";
import { UnitRequestsCard } from "./UnitRequestsCard";
import { UnitTeacherTab } from "./UnitTeacherTab";
import { EMAIL, REMINDER_MAX, coordinate, hoursText, isReminderDay, toBody, toDraft, type Draft, type Problems, type ReminderDayKey } from "./unitDraft";
import { ABOUT_MAX, openingHoursProblems } from "@/features/organization/publicData";
import { ONLINE_KEYS, PORTAL_REQUEST_KEYS, VISIBLE_TEACHER_KEYS, type UnitDetail, type useUnitDetail } from "./useUnitSettings";
import { ActionError } from "@/components/errors/ActionError";

/** As partes da unidade dentro da Academia (issue 1268): cada uma numa aba, com o mesmo rascunho. */
const SECTIONS = ["dados", "recebimento", "regras"] as const;
export type UnitSection = (typeof SECTIONS)[number];
export interface UnitSections {
  /** Marca da aba com erro. */
  flag: (tab: string) => ReactNode;
  section: (id: UnitSection) => ReactNode;
}

// Aba de cada erro do servidor; o que não é de Recebimento nem de Regras (endereço, contatos...) é da aba Dados.
const sectionOfServerField = (field: string): UnitSection => {
  if (/^settings\.(dueDay|enrollmentFee|pixKey|onlineMethods|pixKeyFallbackEnabled)/.test(field)) return "recebimento";
  return /^settings\.(reminders|portalRequests|teacherPermissions)/.test(field) ? "regras" : "dados";
};

export function UnitSettingsForm({
  detail,
  api,
  coordinator,
  tab,
  setTab,
  children,
}: {
  detail: UnitDetail;
  api: ReturnType<typeof useUnitDetail>;
  coordinator: boolean;
  tab: string;
  setTab: (id: string) => void;
  children: (unit: UnitSections) => ReactNode;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const { save, adopt } = api;
  const saveButton = useRef<HTMLButtonElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const conflict = useEditConflict(api.fetchCurrent);
  const [nonce, setNonce] = useState(0); // "Descartar" e "Recarregar" remontam os campos, que guardam o valor inicial por conta própria
  const [base, setBase] = useState(() => toDraft(detail));
  const [d, setD] = useState(base);
  const [focusError, setFocusError] = useState(0);
  const wantsFocus = useRef(false); // Enter com erro: o foco vai ao primeiro campo inválido quando a aba abrir
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof Draft>(k: K) => (v: Draft[K]) => setD((p) => ({ ...p, [k]: v }));

  const lat = coordinate(d.latitude);
  const lon = coordinate(d.longitude);
  const reminderProblem = (key: ReminderDayKey) => {
    const { days } = d.reminders[key];
    if (!isReminderDay(key, days)) return t("unitSettings.reminderDaysInvalid", { max: REMINDER_MAX[key] });
    return key === "afterSecond" && Number(days) === Number(d.reminders.afterFirst.days) ? t("unitSettings.reminderDaysRepeated") : undefined;
  };
  const problems: Problems = {
    "reminders.before": reminderProblem("before"),
    "reminders.afterFirst": reminderProblem("afterFirst"),
    "reminders.afterSecond": reminderProblem("afterSecond"),
    cnpj: d.cnpj !== "" && !isValidCnpj(d.cnpj) ? t("unitSettings.cnpjInvalid") : undefined,
    postalCode: d.postalCode !== "" && onlyDigits(d.postalCode).length !== 8 ? t("unitSettings.postalCodeInvalid") : undefined,
    coordinates:
      (lat === null) !== (lon === null) || (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90)) || (lon !== null && (!Number.isFinite(lon) || Math.abs(lon) > 180))
        ? t("unitSettings.coordinatesInvalid")
        : undefined,
    phone: d.phone !== "" && !isValidPhone(d.phone) ? t("fields.phoneInvalid") : undefined,
    email: d.email.trim() !== "" && !EMAIL.test(d.email.trim()) ? t("unitSettings.emailInvalid") : undefined,
    dueDay: d.dueDay === null || d.dueDay < 5 || d.dueDay > 28 ? t("unitSettings.dueDayInvalid") : undefined,
    about: d.about.trim().length > ABOUT_MAX ? t("unitSettings.aboutTooLong") : undefined,
    // RN-PAG-04a: ao menos um meio online fica ligado, como no servidor.
    onlineMethods: ONLINE_KEYS.some((k) => d.onlineMethods[k]) ? undefined : t("unitSettings.onlineNone"),
  };
  // Issue 627: cada período com problema leva a mensagem no índice que o servidor usaria (openingHours[i]).
  for (const { index, problem } of openingHoursProblems(d.hours)) problems[`openingHours[${index}]`] ??= t(`unitSettings.hours.problems.${problem}`);
  const dirty = JSON.stringify(d) !== JSON.stringify(base);
  const blocked = Object.values(problems).some(Boolean);
  // Abas com erro: o que foi digitado (vencimento e meios online são de Recebimento, lembretes são de Regras, o resto é de Dados) e o que o servidor recusou.
  const sectionOfProblem = (key: string): UnitSection => (key.startsWith("reminders.") ? "regras" : key === "dueDay" || key === "onlineMethods" ? "recebimento" : "dados");
  const localErrors = new Set(Object.entries(problems).flatMap(([k, v]): UnitSection[] => (v ? [sectionOfProblem(k)] : [])));
  const withError = new Set<string>([...localErrors, ...Object.keys(errors).map(sectionOfServerField)]);

  // Depois de abrir a aba com o erro, o foco vai ao primeiro campo inválido dela.
  useEffect(() => {
    if (!wantsFocus.current || tab !== "dados") return; // a troca de aba é navegação: o foco espera a aba Dados abrir
    wantsFocus.current = false;
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [focusError, tab]);

  // Devolve false quando outra pessoa salvou antes (409): a janela de conflito abre e a edição fica como está (RNF-15).
  async function submit(version?: number): Promise<boolean> {
    setBusy(true);
    setErrors({});
    try {
      const saved = await save(toBody(d, base), version);
      const next = toDraft(saved);
      setBase(next);
      setD(next);
      toast.success(t("unitSettings.saved"));
    } catch (e) {
      if (e instanceof ApiError && e.code === "EDIT_CONFLICT") {
        conflict.open();
        return false;
      }
      const fields = e instanceof ApiError ? e.fields : [];
      setErrors(Object.fromEntries(fields.map((f) => [f.field, f.message])));
      const first = fields.map((f) => sectionOfServerField(f.field)).sort((a, b) => SECTIONS.indexOf(a) - SECTIONS.indexOf(b))[0];
      if (first) setTab(first);
      toast.error(fields.length ? t("unitSettings.saveError") : <ActionError plain error={e} />);
    } finally {
      setBusy(false);
    }
    return true;
  }

  function discard() {
    setD(base);
    setErrors({});
    setNonce((n) => n + 1);
  }

  function differences(current: UnitDetail): Difference[] {
    const c = toDraft(current);
    const text = (v: unknown) =>
      typeof v === "boolean" ? t(v ? "editConflict.yes" : "editConflict.no") : Array.isArray(v) ? v.join(", ") : v === null || v === "" ? t("editConflict.empty") : String(v);
    const money = (v: unknown) => (typeof v === "number" ? formatCurrency(v) : text(v));
    const fields: [string, unknown, unknown, (v: unknown) => string][] = [
      [t("unitSettings.cnpj"), d.cnpj, c.cnpj, text],
      [t("unitSettings.legalName"), d.legalName.trim(), c.legalName, text],
      [t("unitSettings.postalCode"), d.postalCode, c.postalCode, text],
      [t("unitSettings.address"), d.address, c.address, text],
      [t("unitSettings.city"), d.city, c.city, text],
      [t("unitSettings.latitude"), d.latitude, c.latitude, text],
      [t("unitSettings.longitude"), d.longitude, c.longitude, text],
      [t("unitSettings.phone"), d.phone, c.phone, text],
      [t("unitSettings.email"), d.email.trim(), c.email, text],
      [t("unitSettings.dueDayLabel"), d.dueDay, c.dueDay, text],
      [t("unitSettings.enrollmentFee"), d.enrollmentFeeEnabled, c.enrollmentFeeEnabled, text],
      [t("unitSettings.enrollmentFeeValue"), d.enrollmentFeeCents, c.enrollmentFeeCents, money],
      [t("unitSettings.pixKey"), d.pixKey, c.pixKey, text],
      ...ONLINE_KEYS.map((k): [string, unknown, unknown, (v: unknown) => string] => [t("unitSettings.onlineSwitch", { method: t(`unitSettings.fees.${k}`) }), d.onlineMethods[k], c.onlineMethods[k], text]),
      [t("unitSettings.pixFallback"), d.pixKeyFallbackEnabled, c.pixKeyFallbackEnabled, text],
      [t("unitSettings.remindersEnabledField"), d.remindersEnabled, c.remindersEnabled, text],
      [t("unitSettings.remindersHour"), d.remindersHour, c.remindersHour, text],
      ...(["before", "due", "afterFirst", "afterSecond"] as const).map((k): [string, unknown, unknown, (v: unknown) => string] => [
        t(`unitSettings.reminderName.${k}`),
        d.reminders[k].enabled,
        c.reminders[k].enabled,
        text,
      ]),
      ...(["before", "afterFirst", "afterSecond"] as const).map((k): [string, unknown, unknown, (v: unknown) => string] => [
        t(`unitSettings.reminderDaysLabel.${k}`),
        d.reminders[k].days,
        c.reminders[k].days,
        text,
      ]),
      ...VISIBLE_TEACHER_KEYS.map((k): [string, unknown, unknown, (v: unknown) => string] => [t(`unitSettings.teacher.${k}`), d.teacher[k], c.teacher[k], text]),
      ...PORTAL_REQUEST_KEYS.map((k): [string, unknown, unknown, (v: unknown) => string] => [
        t(`unitSettings.links.portalRequests.conflict.${k}`),
        d.portalRequests[k],
        c.portalRequests[k],
        text,
      ]),
      [t("unitSettings.about"), d.about.trim(), c.about, text],
      [t("unitSettings.hours.title"), hoursText(d.hours), hoursText(c.hours), text],
    ];
    return fields
      .filter(([, mine, now]) => JSON.stringify(mine) !== JSON.stringify(now))
      .map(([label, mine, now, show]) => ({ label, mine: show(mine), current: show(now) }));
  }

  function reload(current: UnitDetail) {
    const next = toDraft(current);
    setBase(next);
    setD(next);
    setErrors({});
    adopt(current);
    setNonce((n) => n + 1);
    conflict.close();
  }

  const shared = { d, set, problems, errors };
  const flag = (id: string) =>
    withError.has(id) ? <CircleAlert role="img" aria-label={t("unitSettings.tabError")} className="ml-1 inline size-4 align-text-bottom text-danger-foreground" /> : undefined;

  const cards: Record<UnitSection, () => ReactNode> = {
    dados: () => <UnitDataTab {...shared} detail={detail} photos={api.photos} />,
    recebimento: () => (
      <UnitPaymentsTab
        {...shared}
        coordinator={coordinator}
        account={{
          status: detail.settings.paymentAccount,
          name: detail.settings.paymentAccountName,
          at: detail.settings.paymentAccountAt,
          by: detail.settings.paymentAccountBy,
        }}
      />
    ),
    regras: () => (
      <div className="flex flex-col gap-4">
        <UnitRemindersTab {...shared} />
        <UnitRequestsCard d={d} set={set} />
        <UnitTeacherTab d={d} set={set} />
      </div>
    ),
  };

  // Um formulário por aba, todos sobre o mesmo rascunho: o que foi digitado numa aba continua ao trocar, e Salvar grava a unidade inteira.
  const section = (id: UnitSection) => (
    <form
      key={`${id}-${nonce}`}
      ref={form}
      className="flex flex-col gap-4"
      noValidate
      // Com o botão desabilitado o Enter não envia: abre a primeira aba com erro; em Dados, o foco vai ao primeiro campo inválido (CA5).
      onKeyDown={(e) => {
        if (e.key !== "Enter" || !blocked || !(e.target instanceof HTMLInputElement)) return;
        e.preventDefault();
        const first = SECTIONS.find((s) => localErrors.has(s))!;
        wantsFocus.current = first === "dados";
        setTab(first);
        setFocusError((n) => n + 1);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked && dirty && !busy) void submit();
      }}
    >
      {cards[id]()}
      {/* R5: o texto de estado vem depois do conteúdo. */}
      <LastChange value={detail.lastChange} />
      <div className="sticky bottom-14 z-20 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background px-4 py-3 md:bottom-0">
        <Button type="button" variant="ghost" disabled={!dirty || busy} onClick={discard}>
          {t("unitSettings.discard")}
        </Button>
        <Button ref={saveButton} type="submit" loading={busy} disabled={blocked || !dirty}>
          {t(`unitSettings.saveSection.${id}`)}
        </Button>
      </div>
    </form>
  );

  return (
    <>
      {children({ flag, section })}
      <EditConflictDialog
        state={conflict.state}
        differences={conflict.state?.status === "ready" ? differences(conflict.state.current) : []}
        busy={busy}
        returnFocusRef={saveButton}
        onRetry={conflict.open}
        onClose={conflict.close}
        onReload={() => conflict.state?.status === "ready" && reload(conflict.state.current)}
        onOverwrite={() => {
          if (conflict.state?.status !== "ready") return;
          void submit(conflict.state.current.version).then((done) => done && conflict.close());
        }}
      />
    </>
  );
}
