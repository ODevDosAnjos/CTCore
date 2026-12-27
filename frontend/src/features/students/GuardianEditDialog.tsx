import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { ActionError } from "@/components/errors/ActionError";
import { CpfField, PhoneField } from "@/components/fields/fields";
import { formatCpf, isValidCpf, isValidPhone } from "@/components/fields/masks";
import { Modal } from "@/components/Modal";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api, ApiError } from "@/lib/api";
import type { StudentGuardianData, StudentGuardianDataInput } from "./types";

type Loaded = { status: "loading" | "error" | "forbidden" | "notFound" } | { status: "ready"; data: StudentGuardianData; version: number };

// RN-RSP-08 (issue 1178): corrige nome, celular, CPF e e-mail do responsável. O servidor diz o que quem abriu pode mudar. Os dados não passam pelo cache de
// consultas: trazem o CPF e precisam ser os atuais a cada abertura.
export function GuardianEditDialog({
  path,
  onClose,
  onSaved,
  onRemoveAccess,
}: {
  /** `/students/{id}/guardians/{guardianId}/data` */
  path: string;
  onClose: () => void;
  onSaved: (name: string) => void;
  onRemoveAccess: () => void;
}) {
  const { t } = useTranslation();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const load = useCallback(() => setAttempt((n) => n + 1), []);
  useEffect(() => {
    let current = true;
    api<StudentGuardianData>(path).then(
      (data) => current && setLoaded({ status: "ready", data, version: attempt }),
      (e: unknown) => {
        const status = e instanceof ApiError ? e.status : 0;
        if (current) setLoaded({ status: status === 403 ? "forbidden" : status === 404 ? "notFound" : "error" });
      },
    );
    return () => {
      current = false;
    };
  }, [path, attempt]);

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title={t("students.record.guardians.edit.title")}>
      {loaded.status === "loading" && <LoadingState />}
      {loaded.status === "error" && (
        <ErrorState
          onRetry={() => {
            setLoaded({ status: "loading" });
            load();
          }}
        />
      )}
      {loaded.status === "forbidden" && <ForbiddenState />}
      {loaded.status === "notFound" && <EmptyState title={t("students.record.guardians.edit.notFound")} text={t("students.record.guardians.edit.notFoundText")} />}
      {loaded.status === "ready" && <Form {...loaded} path={path} onClose={onClose} onSaved={onSaved} onRemoveAccess={onRemoveAccess} onStale={load} />}
    </Modal>
  );
}

function Form({
  data,
  version,
  path,
  onClose,
  onSaved,
  onRemoveAccess,
  onStale,
}: {
  data: StudentGuardianData;
  version: number;
  path: string;
  onClose: () => void;
  onSaved: (name: string) => void;
  onRemoveAccess: () => void;
  onStale: () => void;
}) {
  const { t, i18n } = useTranslation();
  const k = "students.record.guardians.";
  const [form, setForm] = useState<StudentGuardianDataInput>({ name: data.name, cpf: data.cpf, email: data.email, phone: data.phone });
  const [seen, setSeen] = useState(version);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ code: string; error: unknown; fields: string[] } | null>(null);
  // Os dados mudaram no servidor (409): o CPF e o e-mail voltam ao que está gravado; nome e celular ficam como a pessoa digitou.
  if (seen !== version) {
    setSeen(version);
    setForm((f) => ({ ...f, cpf: data.cpf, email: data.email }));
  }
  const set = (key: keyof StudentGuardianDataInput, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const local = { name: form.name.trim().length < 2, cpf: !isValidCpf(form.cpf), email: !/^\S+@\S+\.\S+$/.test(form.email.trim()), phone: !isValidPhone(form.phone) };
  const error = (field: keyof typeof local) => (failure?.fields.includes(field) ? t(`${k}errors.VALIDATION_ERROR`) : shown && local[field] ? t(`${k}required`) : undefined);
  const errs = { name: error("name"), cpf: error("cpf"), email: error("email"), phone: error("phone") };
  const active = data.access === "ACTIVE";
  const newEmail = data.canChangeEmail && form.email.trim().toLowerCase() !== data.email.toLowerCase();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setShown(true);
    if (busy || Object.values(local).some(Boolean)) return;
    setBusy(true);
    setFailure(null);
    const body: StudentGuardianDataInput = { name: form.name.trim(), cpf: form.cpf, email: form.email.trim(), phone: form.phone };
    try {
      await api(path, { method: "PUT", body });
      onSaved(body.name);
    } catch (err) {
      const refused = err instanceof ApiError ? err : null;
      setFailure({ code: refused?.code ?? "generic", error: err, fields: (refused?.fields ?? []).map((f) => f.field.split(".").pop()!) });
      if (refused?.code === "CONFLICT") onStale();
    } finally {
      setBusy(false);
    }
  }

  const key = `${k}errors.${failure?.code}`;
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      {failure && failure.fields.length === 0 && <Banner tone="danger">{i18n.exists(key) ? t(key) : <ActionError plain error={failure.error} />}</Banner>}
      {data.otherStudents > 0 && <Banner tone="info">{t(`${k}edit.others`, { count: data.otherStudents })}</Banner>}
      <Field label={t(`${k}name`)} error={errs.name}>
        {(c) => <Input {...c} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" />}
      </Field>
      {data.canChangeIdentity ? (
        <div>
          <CpfField key={version} label={t(`${k}cpf`)} initial={data.cpf} onChange={(v) => set("cpf", v)} />
          {errs.cpf && <p className="text-sm text-danger-foreground">{errs.cpf}</p>}
        </div>
      ) : (
        <Field label={t(`${k}cpf`)}>{(c) => <Input {...c} readOnly value={formatCpf(data.cpf)} />}</Field>
      )}
      <Field label={t(`${k}email`)} error={errs.email} hint={active ? t(`${k}edit.activeEmail`, { name: data.name }) : newEmail ? t(`${k}edit.newEmail`) : undefined}>
        {(c) => <Input {...c} type="email" readOnly={!data.canChangeEmail} value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="off" />}
      </Field>
      {!data.canChangeIdentity && <p className="text-sm text-muted-foreground">{t(`${k}edit.outOfReach`)}</p>}
      {data.canRemoveAccess && (
        <div className="flex flex-col items-start gap-2">
          <p className="text-sm text-muted-foreground">{t(`${k}edit.wrongPerson`, { name: data.name })}</p>
          <Button type="button" writes variant="secondary" className="min-h-11" onClick={onRemoveAccess}>
            {t("students.record.summary.access.remove")}
          </Button>
        </div>
      )}
      <div>
        <PhoneField label={t(`${k}phone`)} initial={data.phone} onChange={(v) => set("phone", v)} />
        {errs.phone && <p className="text-sm text-danger-foreground">{errs.phone}</p>}
      </div>
      <p className="text-xs text-muted-foreground">{t(`${k}edit.anotherPerson`)}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={onClose}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" className="min-h-11" loading={busy}>
          {t(`${k}edit.save`)}
        </Button>
      </div>
    </form>
  );
}
