import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { Button } from "@/components/ui/button";
import { Banner } from "@/components/ui/banner";
import { Input } from "@/components/ui/field";
import { ReasonSelect } from "@/components/ReasonSelect";
import { EMPTY_REASON, reasonBody, reasonValid, type ReasonValue } from "@/features/reasons/reasons";
import { CpfField, PhoneField } from "@/components/fields/fields";
import { isValidCpf, isValidPhone } from "@/components/fields/masks";
import { api, ApiError } from "@/lib/api";
import type { StudentGuardianInput } from "./types";
import { ActionError } from "@/components/errors/ActionError";

const empty = { name: "", cpf: "", email: "", phone: "", financial: false, reason: EMPTY_REASON as ReasonValue };

// RN-RSP-02: vincula um responsável (nome, CPF, e-mail, celular, financeiro e o motivo que o servidor exige). Erro do servidor aparece junto do campo ou no alto, sem fechar.
export function GuardianLinkDialog({ studentId, open, onOpenChange, onLinked }: { studentId: string; open: boolean; onOpenChange: (o: boolean) => void; onLinked: (name: string) => void }) {
  const { t, i18n } = useTranslation();
  const [form, setForm] = useState(empty);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [server, setServer] = useState<{ fields: Record<string, string>; code: string; error: unknown } | null>(null);
  const set = <K extends keyof typeof empty>(key: K, value: (typeof empty)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const local: Record<string, boolean> = {
    name: form.name.trim().length < 2,
    cpf: !isValidCpf(form.cpf),
    email: !/^\S+@\S+\.\S+$/.test(form.email.trim()),
    phone: !isValidPhone(form.phone),
    reason: !reasonValid(form.reason),
  };
  const error = (field: string) => (server?.fields[field] ? t("students.record.guardians.errors.VALIDATION_ERROR") : shown && local[field] ? t("students.record.guardians.required") : undefined);
  const errs = { name: error("name"), cpf: error("cpf"), email: error("email"), phone: error("phone"), reason: undefined };

  function close(o: boolean) {
    if (!o) {
      setForm(empty);
      setShown(false);
      setServer(null);
    }
    onOpenChange(o);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setShown(true);
    if (busy || Object.values(local).some(Boolean)) return;
    setBusy(true);
    setServer(null);
    const body: StudentGuardianInput = { name: form.name.trim(), cpf: form.cpf, email: form.email.trim(), phone: form.phone, financial: form.financial, ...reasonBody(form.reason) };
    try {
      await api(`/students/${studentId}/guardians`, { method: "POST", body });
      onLinked(body.name);
      close(false);
    } catch (err) {
      const failure = err instanceof ApiError ? err : null;
      setServer({
        code: failure?.code ?? "generic",
      error: err,
        fields: Object.fromEntries((failure?.fields ?? []).map((f) => [f.field.split(".").pop()!, f.message])),
      });
    } finally {
      setBusy(false);
    }
  }

  
  const key = `students.record.guardians.errors.${server?.code}`;
  const serverText = server && !Object.keys(server.fields).length ? i18n.exists(key) ? t(key) : <ActionError plain error={server.error} /> : null;
  return (
    <Modal open={open} onOpenChange={close} title={t("students.record.guardians.linkTitle")}>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        {serverText && (
          <Banner tone="danger">
            {serverText}
          </Banner>
        )}
        <div>
          <label htmlFor="guardian-name" className="block text-sm font-medium">
            {t("students.record.guardians.name")}
          </label>
          <Input id="guardian-name" value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" aria-invalid={Boolean(errs.name) || undefined} />
          {errs.name && <p className="text-sm text-danger-foreground">{errs.name}</p>}
        </div>
        <CpfField label={t("students.record.guardians.cpf")} onChange={(v) => set("cpf", v)} />
        {errs.cpf && <p className="text-sm text-danger-foreground">{errs.cpf}</p>}
        <div>
          <label htmlFor="guardian-email" className="block text-sm font-medium">
            {t("students.record.guardians.email")}
          </label>
          <Input id="guardian-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" aria-invalid={Boolean(errs.email) || undefined} />
          {errs.email && <p className="text-sm text-danger-foreground">{errs.email}</p>}
        </div>
        <PhoneField label={t("students.record.guardians.phone")} onChange={(v) => set("phone", v)} />
        {errs.phone && <p className="text-sm text-danger-foreground">{errs.phone}</p>}
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" className="size-5" checked={form.financial} onChange={(e) => set("financial", e.target.checked)} />
          {t("students.record.guardians.makeItFinancial")}
        </label>
        <ReasonSelect context="LINK_GUARDIAN" label={t("students.record.guardians.reason")} value={form.reason} onChange={(v) => set("reason", v)} error={server?.fields.reason ? t("students.record.guardians.errors.VALIDATION_ERROR") : shown && !form.reason.code ? t("reasons.required") : undefined} textError={server?.fields.reasonText ? server.fields.reasonText : undefined} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" className="min-h-11" onClick={() => close(false)}>
            {t("common.cancel")}
          </Button>
          <Button type="submit" className="min-h-11" loading={busy}>
            {t("students.record.guardians.submit")}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
