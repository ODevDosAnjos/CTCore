import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import type { TFunction } from "i18next";
import { DocumentTextDialog } from "@/components/DocumentTextDialog";
import { WhatsAppButton } from "@/components/WhatsAppButton";
import { formatPhone, isValidPhone, normalizePhone, onlyDigits } from "@/components/fields/masks";
import { useFormErrors } from "@/components/fields/useFormErrors";
import { BackAction, EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Turnstile } from "@/features/auth/Turnstile";
import { OrgMark } from "@/features/portal/OrgMark";
import { ApiError, api } from "@/lib/api";
import { useApiQuery } from "@/lib/useApiQuery";
import { ThemeToggle } from "@/theme/ThemeToggle";

interface TrialUnit {
  shortName: string;
  organizationName: string;
  logoUrl: string | null;
  unitName: string;
  address: string | null;
  phone: string | null;
  accepting: boolean;
  modalities: { id: string; name: string }[];
}
type Sent = { phone: string; childName: string | null };

const PERIODS = ["MORNING", "AFTERNOON", "EVENING"];

/** O botão do WhatsApp da unidade, com o telefone dela (D1). */
const contact = (t: TFunction, unit: TrialUnit) => ({ phone: unit.phone, label: t("trial.whatsapp"), message: t("trial.whatsappText", { unit: unit.unitName }) });

// RF-AEX-01: página pública da aula experimental grátis, sem sessão e sem moldura.
export function TrialPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { unidade = "" } = useParams();
  const q = useApiQuery<TrialUnit>(`/public/trial/${encodeURIComponent(unidade)}`, true);
  // Na troca do nome antigo pelo atual, a unidade já lida segura o formulário na tela (e o que foi digitado) até a nova leitura chegar.
  const unit = q.data ?? (q.last?.shortName === unidade ? q.last : undefined);
  const [sent, setSent] = useState<Sent | null>(null);

  // RN-ORG-15: o nome curto antigo abre a página e o endereço passa ao atual.
  useEffect(() => {
    if (unit && unit.shortName !== unidade) void navigate(`/aula/${unit.shortName}`, { replace: true });
  }, [unit, unidade, navigate]);
  useEffect(() => {
    if (unit) document.title = t("trial.documentTitle", { organization: unit.organizationName, unit: unit.unitName });
  }, [unit, t]);

  function body() {
    if (q.status === "notFound") return <EmptyState title={t("notFound.title")} text={t("trial.notFoundText")} action={<BackAction />} />;
    if (q.status === "error" || q.status === "forbidden") return <ErrorState onRetry={q.reload} />;
    if (!unit) return <LoadingState />;
    if (!unit.accepting)
      return (
        <>
          <h1 className="sr-only">{t("trial.title")}</h1>
          <EmptyState title={t("trial.closedTitle")} text={unit.phone ? t("trial.closedText", { phone: formatPhone(unit.phone) }) : t("trial.closedTextNoPhone")} action={<WhatsAppButton {...contact(t, unit)} />} />
        </>
      );
    if (sent)
      return (
        <div role="status" className="flex flex-col items-start gap-3">
          <h1 className="text-xl font-semibold">{t("trial.sentTitle")}</h1>
          <p className="text-sm">
            {sent.childName ? t("trial.sentChild", { phone: sent.phone, child: sent.childName }) : t("trial.sentText", { phone: sent.phone })}
          </p>
          <Button type="button" className="min-h-11" onClick={() => setSent(null)}>
            {t("trial.again")}
          </Button>
        </div>
      );
    return <TrialForm unit={unit} onSent={setSent} onClosed={q.reload} />;
  }

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center justify-between gap-2 border-b px-4 py-2">
        {unit ? (
          <div className="flex min-w-0 items-center gap-3">
            <OrgMark name={unit.organizationName} logoUrl={unit.logoUrl} />
            <div className="min-w-0">
              <p className="break-words font-semibold">{unit.organizationName}</p>
              <p className="break-words text-sm text-muted-foreground">{[unit.unitName, unit.address].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
        ) : (
          <span className="text-lg font-semibold">{t("app.name")}</span>
        )}
        <ThemeToggle />
      </header>
      <main className="mx-auto w-full max-w-md grow px-4 py-6">
        <div className="rounded-lg border bg-card p-4 text-card-foreground">{body()}</div>
      </main>
      <footer className="px-4 py-4 text-center text-xs text-muted-foreground">
        {unit?.phone && <p>{formatPhone(unit.phone)}</p>}
        <p>{t("trial.madeWith")}</p>
      </footer>
    </div>
  );
}

/** O estado fica aqui, por isso uma falha de envio nunca apaga o que foi digitado (RF-AEX-01). */
function TrialForm({ unit, onSent, onClosed }: { unit: TrialUnit; onSent: (sent: Sent) => void; onClosed: () => void }) {
  const { t } = useTranslation();
  const [v, setV] = useState({ contactName: "", phone: "", childName: "", childAge: "", modalityId: "", message: "" });
  const [forChild, setForChild] = useState(false);
  const [periods, setPeriods] = useState<string[]>([]);
  const [accepted, setAccepted] = useState(false);
  const [reading, setReading] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<"failed" | "tooMany" | "challenge" | null>(null);
  const [server, setServer] = useState<Record<string, boolean>>({});
  const set = (key: keyof typeof v) => (value: string) => {
    setV((s) => ({ ...s, [key]: value }));
    setServer((s) => ({ ...s, [key]: false }));
  };

  const age = Number(v.childAge);
  const messages: Record<string, string> = {
    contactName: t("trial.required"),
    phone: t("trial.phoneInvalid"),
    childName: t("trial.required"),
    childAge: t("trial.childAgeInvalid"),
    acceptPrivacy: t("trial.privacyRequired"),
    modalityId: t("trial.modalityInvalid"),
    message: t("trial.messageInvalid"),
  };
  const form = useFormErrors(() => ({
    contactName: v.contactName.trim() ? undefined : messages.contactName,
    phone: isValidPhone(v.phone) && normalizePhone(v.phone).length === 11 ? undefined : messages.phone,
    childName: !forChild || v.childName.trim() ? undefined : messages.childName,
    childAge: !forChild || (age >= 1 && age <= 17) ? undefined : messages.childAge,
    acceptPrivacy: accepted ? undefined : messages.acceptPrivacy,
  }));
  const err = (name: string) => (server[name] ? messages[name] : form.error(name));
  const privacyError = err("acceptPrivacy");

  async function submit(e?: FormEvent) {
    e?.preventDefault();
    if (sending) return;
    setNotice(null);
    if (form.touchAll()) return;
    setSending(true);
    try {
      await api<void>(`/public/trial/${encodeURIComponent(unit.shortName)}/requests`, {
        method: "POST",
        body: {
          contactName: v.contactName.trim(),
          phone: onlyDigits(normalizePhone(v.phone)),
          forChild,
          ...(forChild ? { childName: v.childName.trim(), childAge: age } : {}),
          ...(v.modalityId ? { modalityId: v.modalityId } : {}),
          periods,
          ...(v.message.trim() ? { message: v.message.trim() } : {}),
          acceptPrivacy: accepted,
          ...(token ? { challengeToken: token } : {}),
        },
      });
      onSent({ phone: formatPhone(v.phone), childName: forChild ? v.childName.trim() : null });
    } catch (error) {
      const failure = error instanceof ApiError ? error : undefined;
      if (failure?.status === 409) onClosed();
      else if (failure?.status === 429) setNotice("tooMany");
      else if (failure?.code === "CHALLENGE_FAILED") {
        setNotice("challenge");
        setResetKey((k) => k + 1);
      } else if (failure?.code === "VALIDATION_ERROR" && failure.fields.length) setServer(Object.fromEntries(failure.fields.map((f) => [f.field, true])));
      else setNotice("failed");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-xl font-semibold">{t("trial.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("trial.free")}</p>
      </div>
      <ol className="list-decimal pl-5 text-sm">
        <li>{t("trial.step1")}</li>
        <li>{t("trial.step2")}</li>
        <li>{t("trial.step3")}</li>
      </ol>
      <form noValidate onSubmit={submit} className="space-y-4" aria-busy={sending}>
        <SegmentedChoice
          label={t("trial.forWhom")}
          options={[{ value: "me", label: t("trial.forMe") }, { value: "child", label: t("trial.forChild") }]}
          value={forChild ? "child" : "me"}
          onChange={(value) => setForChild(value === "child")}
        />
        <Field label={t("trial.contactName")} required error={err("contactName")}>
          {(c) => <Input {...c} autoComplete="name" maxLength={120} value={v.contactName} onChange={(e) => set("contactName")(e.target.value)} onBlur={() => form.touch("contactName")} />}
        </Field>
        <Field label={t("trial.phone")} required error={err("phone")}>
          {(c) => <Input {...c} type="tel" inputMode="tel" autoComplete="tel" value={v.phone} onChange={(e) => set("phone")(formatPhone(e.target.value))} onBlur={() => form.touch("phone")} />}
        </Field>
        {forChild && (
          <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
            <Field label={t("trial.childName")} required error={err("childName")}>
              {(c) => <Input {...c} maxLength={120} value={v.childName} onChange={(e) => set("childName")(e.target.value)} onBlur={() => form.touch("childName")} />}
            </Field>
            <Field label={t("trial.childAge")} required error={err("childAge")}>
              {(c) => <Input {...c} inputMode="numeric" maxLength={2} value={v.childAge} onChange={(e) => set("childAge")(onlyDigits(e.target.value))} onBlur={() => form.touch("childAge")} />}
            </Field>
          </div>
        )}
        <Field label={t("trial.modality")} error={err("modalityId")}>
          {(c) => (
            <Select {...c} value={v.modalityId} onChange={(e) => set("modalityId")(e.target.value)}>
              <option value="">{t("trial.modalityUnknown")}</option>
              {unit.modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <fieldset>
          <legend className="text-sm font-medium">{t("trial.periods")}</legend>
          <div className="flex flex-wrap gap-x-4">
            {PERIODS.map((p) => (
              <Checkbox key={p} label={t(`trial.period.${p}`)} checked={periods.includes(p)} onChange={(e) => setPeriods((all) => (e.target.checked ? [...all, p] : all.filter((x) => x !== p)))} />
            ))}
          </div>
        </fieldset>
        <Field label={t("trial.message")} error={err("message")}>
          {(c) => <Textarea {...c} maxLength={500} value={v.message} onChange={(e) => set("message")(e.target.value)} />}
        </Field>
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Checkbox label={t("trial.privacyAccept")} aria-invalid={privacyError ? true : undefined} checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
            <Button type="button" variant="ghost" className="min-h-11" onClick={() => setReading(true)}>
              {t("trial.privacyRead")}
            </Button>
          </div>
          {privacyError && <p className="text-xs text-danger-foreground">{privacyError}</p>}
        </div>
        {notice && (
          <Banner tone="danger">
            <div className="flex flex-col items-start gap-2">
              <p>{t(`trial.${notice}`)}</p>
              {notice === "failed" && <WhatsAppButton {...contact(t, unit)} />}
            </div>
          </Banner>
        )}
        <Turnstile onToken={setToken} resetKey={resetKey} />
        <Button type="submit" size="lg" className="w-full" loading={sending}>
          {t("trial.submit")}
        </Button>
      </form>
      {notice !== "failed" && <WhatsAppButton {...contact(t, unit)} />}
      {reading && <PrivacyDialog onClose={() => setReading(false)} />}
    </div>
  );
}

function PrivacyDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const q = useApiQuery<{ body: string }>("/public/documents/PRIVACY");
  return <DocumentTextDialog title={t("documentText.names.PRIVACY")} body={q.data?.body} failed={q.status === "error" || q.status === "notFound"} onRetry={q.reload} onClose={onClose} />;
}
