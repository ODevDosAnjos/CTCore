import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Modal } from "@/components/Modal";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { BlockerChecklist } from "@/components/ui/blocker-checklist";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { useToast } from "@/components/ui/toast";
import { ReauthDialog } from "@/features/auth/ReauthDialog";
import { ApiError, api } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/format";
import { ActionError } from "@/components/errors/ActionError";

// Espelha StudentAnonymizationCheck do OpenAPI.
interface Check {
  name: string;
  status: "NONE" | "ACTIVE" | "INACTIVE" | "PAUSED" | "FORMER";
  formerSince: string | null;
  activeModalities: number;
  openDebtCents: number;
  deletionRequest: { requestedAt: string; dueAt: string } | null;
  anonymized: boolean;
  canAnonymize: boolean;
}
type Phase = "form" | "reauth" | "sending" | "failed" | "forbidden";
type Loaded = { key: string; check?: Check; forbidden?: boolean };

const WORD = "ANONIMIZAR";
const k = "students.record.anonymize.";

// RF-LGP-04: mostra o que impede e o resumo, pede ANONIMIZAR e a senha (RN-ACE-21); só então chama a rota.
export function AnonymizeStudentDialog({ studentId, open, onClose, onDone }: { studentId: string; open: boolean; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [tick, setTick] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const [word, setWord] = useState("");
  const [phase, setPhase] = useState<Phase>("form");
  const [failure, setFailure] = useState<unknown>(null);
  const [error, setError] = useState<string>();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    // reinicia ao abrir, não ao fechar: a janela some sem piscar o esqueleto
    setWasOpen(open);
    if (open) setTick((n) => n + 1);
  }
  const key = `${studentId}:${tick}`;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    api<Check>(`/students/${studentId}/anonymization-check`).then(
      (check) => alive && setLoaded({ key, check }),
      (e) => alive && setLoaded({ key, forbidden: e instanceof ApiError && e.status === 403 }),
    );
    return () => {
      alive = false;
    };
  }, [open, studentId, key]);

  const current = loaded?.key === key ? loaded : undefined;
  const check = current?.check;
  const ready = !!check?.canAnonymize && word.trim().toUpperCase() === WORD;

  function close() {
    setWord("");
    setError(undefined);
    setPhase("form");
    onClose();
  }

  async function send(token: string) {
    setPhase("sending");
    try {
      await api(`/students/${studentId}/anonymization`, { method: "POST", body: { confirmation: word.trim() }, headers: { "X-Reauth-Token": token } });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 400) {
        setError(t(`${k}wordInvalid`));
        setPhase("form");
      } else if (status === 409) {
        setTick((n) => n + 1); // mostra o que impede agora, ou que já foi anonimizado
        setPhase("form");
      } else {
        setFailure(e);
        setPhase(status === 403 ? "forbidden" : "failed");
      }
      return;
    }
    toast.success(t(`${k}done`));
    close();
    onDone();
  }

  return (
    <>
      <Modal
        open={open && phase !== "reauth"}
        onOpenChange={(o) => !o && phase !== "sending" && close()}
        size="sm"
        scrim="canvas"
        tone="danger"
        title={t(`${k}title`)}
        footer={
          check ? (
            <>
              <Button type="button" variant="ghost" className="min-h-11" onClick={close} disabled={phase === "sending"}>
                {t("common.close")}
              </Button>
              {check.anonymized ? null : (
                <Button type="submit" form="anonymize-student-form" variant="danger" className="min-h-11" loading={phase === "sending"} disabled={!ready} aria-label={t(`${k}confirmLabel`)}>
                  {t(`${k}confirm`)}
                </Button>
              )}
            </>
          ) : undefined
        }
      >
        {phase === "forbidden" || current?.forbidden ? (
          <ForbiddenState />
        ) : phase === "failed" ? (
          <ActionError error={failure} action={{ label: t("states.retry"), onClick: () => setPhase("reauth") }} />
        ) : !current ? (
          <LoadingState />
        ) : !check ? (
          <ErrorState onRetry={() => setTick((n) => n + 1)} />
        ) : check.anonymized ? (
          <p className="text-sm">{t(`${k}already`)}</p>
        ) : (
          <form
            id="anonymize-student-form"
            noValidate
            className="flex flex-col gap-3"
            aria-busy={phase === "sending"}
            onSubmit={(e) => {
              e.preventDefault();
              if (ready && phase === "form") setPhase("reauth");
            }}
          >
            <p className="text-sm">{t(`${k}summary`)}</p>
            <p className="text-sm font-medium">{t(`${k}who`, { name: check.name })}</p>
            <ul className="list-disc pl-5 text-sm">
              <li>{check.formerSince ? t(`${k}former`, { date: formatDate(check.formerSince) }) : t(`${k}status.${check.status}`)}</li>
              <li>{check.openDebtCents > 0 ? t(`${k}debt`, { amount: formatCurrency(check.openDebtCents) }) : t(`${k}noDebt`)}</li>
              {check.deletionRequest ? <li>{t(`${k}request`, { date: formatDate(check.deletionRequest.requestedAt), due: formatDate(check.deletionRequest.dueAt) })}</li> : null}
            </ul>
            <BlockerChecklist
              label={t(`${k}blockedHead`)}
              items={[
                check.activeModalities > 0 ? { text: t(`${k}modalities`, { count: check.activeModalities }) } : { text: t(`${k}modalitiesFree`), ok: true },
                check.openDebtCents > 0 ? { text: t(`${k}debt`, { amount: formatCurrency(check.openDebtCents) }) } : { text: t(`${k}debtFree`), ok: true },
              ]}
            />
            {check.canAnonymize ? (
              <>
                <p className="text-sm">{t(`${k}warning`)}</p>
                <Field label={t(`${k}typeLabel`)} error={error} alertError>
                  {(c) => (
                    <Input
                      {...c}
                      autoComplete="off"
                      value={word}
                      onChange={(e) => {
                        setWord(e.target.value);
                        setError(undefined);
                      }}
                    />
                  )}
                </Field>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">{t(`${k}guidance`)}</p>
            )}
          </form>
        )}
      </Modal>
      <ReauthDialog open={open && phase === "reauth"} action="ANONYMIZE_STUDENT" onClose={() => setPhase("form")} onConfirmed={(token) => void send(token)} />
    </>
  );
}
