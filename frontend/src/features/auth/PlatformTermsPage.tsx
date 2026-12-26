import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate } from "react-router";
import { DocumentTextDialog } from "@/components/DocumentTextDialog";
import { ActionError } from "@/components/errors/ActionError";
import { AuthShell } from "@/components/layout/AuthShell";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ApiError } from "@/lib/api";
import { LogoutButton } from "./LogoutButton";
import { usePlatformTerms, type PlatformPending } from "./usePlatformTerms";

const key = (p: PlatformPending) => `${p.kind}:${p.version}`;

// RF-PNL-07: novo aceite do Coordenador, sem moldura. Um 409 recarrega os documentos, que voltam desmarcados.
export function PlatformTermsPage() {
  const { t } = useTranslation();
  const terms = usePlatformTerms();
  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set());
  const [reading, setReading] = useState<PlatformPending | null>(null);
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [cause, setCause] = useState<unknown>(null);
  const pending = terms.data?.items;

  async function submit(items: PlatformPending[]) {
    setBusy(true);
    setConflict(false);
    setCause(null);
    try {
      await terms.accept(items);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setConflict(true);
        terms.retry();
      } else setCause(e);
    }
    setBusy(false);
  }

  if (pending && pending.length === 0) return <Navigate to="/" replace />;
  let body;
  if (terms.status === "loading") body = <LoadingState />;
  else if (terms.status === "forbidden") body = <ForbiddenState />;
  else if (!pending) body = <ErrorState onRetry={terms.retry} />;
  else
    body = (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t("platformTerms.intro")}</p>
        {pending.map((p) => (
          <div key={key(p)} className="flex items-center justify-between gap-2">
            <Checkbox
              label={t(`platformTerms.accept.${p.kind}`, { version: p.version })}
              checked={marks.has(key(p))}
              onChange={(e) =>
                setMarks((old) => {
                  const next = new Set(old);
                  if (e.target.checked) next.add(key(p));
                  else next.delete(key(p));
                  return next;
                })
              }
            />
            <Button variant="ghost" size="sm" aria-label={t(`documentText.readName.${p.kind}`)} onClick={() => setReading(p)}>
              {t("documentText.read")}
            </Button>
          </div>
        ))}
        {conflict && <Banner tone="warn">{t("platformTerms.conflict")}</Banner>}
        {cause != null && <ActionError error={cause} />}
        <div className="flex items-center justify-between gap-2">
          <LogoutButton label={t("platformTerms.leave")} />
          <Button loading={busy} disabled={!pending.every((p) => marks.has(key(p)))} onClick={() => void submit(pending)}>
            {t("platformTerms.submit")}
          </Button>
        </div>
      </div>
    );
  return (
    <AuthShell title={t("platformTerms.title")} focusTitle>
      {body}
      {reading && <DocumentTextDialog title={t(`documentText.names.${reading.kind}`)} body={reading.body} onClose={() => setReading(null)} />}
    </AuthShell>
  );
}
