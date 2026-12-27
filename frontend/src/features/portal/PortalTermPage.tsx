import { Fragment, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate } from "react-router";
import { PageHeader } from "@/components/ui/page-header";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from "@/components/states";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { LogoutButton } from "@/features/auth/LogoutButton";
import { useSession } from "@/features/auth/SessionProvider";
import { ApiError } from "@/lib/api";
import { OrgMark } from "./OrgMark";
import { usePortalTerm, type PortalTermPending } from "./usePortalTerm";
import { ActionError } from "@/components/errors/ActionError";

const enrollmentKey = (p: PortalTermPending) => `matricula:${p.id}:${p.term.hash ?? p.term.version}`;
const imageKey = (p: PortalTermPending) => `imagem:${p.id}:${p.imageUse.version}`;

// Um termo: título, texto em rolagem própria e a caixa dele.
function Term({
  title,
  body,
  height,
  label,
  hint,
  checked,
  onChange,
}: {
  title: string;
  body: string;
  height: string;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const titleId = useId();
  const hintId = useId();
  return (
    <section className="flex flex-col gap-2">
      <h2 id={titleId} className="text-sm font-semibold">
        {title}
      </h2>
      <div
        role="region"
        aria-labelledby={titleId}
        tabIndex={0}
        className={`${height} overflow-y-auto rounded-md border bg-card p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring`}
      >
        <p className="whitespace-pre-wrap break-words text-sm">{body}</p>
      </div>
      <div className="rounded-md border p-3">
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            className="size-4 shrink-0 accent-brand"
            aria-describedby={hintId}
            checked={checked}
            onChange={(e) => onChange(e.target.checked)}
          />
          <span className="min-w-0">{label}</span>
        </label>
        <p id={hintId} className="ml-7 break-words text-xs text-muted-foreground">
          {hint}
        </p>
      </div>
    </section>
  );
}

// RN-MAT-11, RN-MAT-12, RN-POR-03: todos os termos pendentes na mesma tela; o uso de imagem é opcional.
export function PortalTermPage() {
  const { t } = useTranslation();
  const [cause, setCause] = useState<unknown>(null);
  const { state } = useSession();
  const toast = useToast();
  const term = usePortalTerm();
  // A chave leva o texto mostrado: no 409 o termo relido muda de chave e volta desmarcado.
  const [marks, setMarks] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [failure, setFailure] = useState<"conflict" | "generic">();
  const mark = (key: string, on: boolean) =>
    setMarks((old) => {
      const next = new Set(old);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });
  // Um POST por aluno, sobre a lista do clique (ela encolhe a cada aceite); o que já gravou fica gravado.
  const submit = async (pending: PortalTermPending[]) => {
    setBusy(true);
    setFailure(undefined);
    try {
      for (const p of pending) await term.accept(p, marks.has(imageKey(p)));
      setAccepted(true);
      toast.success(t("portalTerm.accepted"));
    } catch (e) {
      const conflict = e instanceof ApiError && e.status === 409;
      setFailure(conflict ? "conflict" : "generic");
      setCause(e);
      if (conflict) term.retry();
      setBusy(false);
    }
  };
  const session = state.status === "ready" ? state.session : undefined;
  const link = session?.links.find((l) => l.id === session.activeLinkId);
  const org = link?.organizationName ?? t("app.name");
  const firstName = session?.account.name?.trim().split(/\s+/)[0];
  const current = term.data?.[0];
  const many = (term.data?.length ?? 0) > 1;
  let body;
  if (term.status === "loading") body = <LoadingState />;
  else if (term.status === "forbidden") body = <ForbiddenState />;
  else if (!term.data) body = <ErrorState onRetry={term.retry} />;
  else if (term.data.length === 0 && accepted)
    return <Navigate to="/" replace />;
  else if (term.data.length === 0) {
    body = (
      <EmptyState
        title={t("portalTerm.emptyTitle")}
        text={t("portalTerm.emptyText")}
        action={
          <Link to="/" className="inline-flex min-h-11 items-center underline">
            {t("portalTerm.emptyAction")}
          </Link>
        }
      />
    );
  } else {
    const pending = term.data;
    const keys = pending.flatMap((p) =>
      p.imageUse.granted ? [enrollmentKey(p)] : [enrollmentKey(p), imageKey(p)],
    );
    body = (
      <div className="flex flex-col gap-6">
        {pending.map((p) => (
          <Fragment key={p.id}>
            <Term
              title={t(many ? "portalTerm.enrollmentTitleNamed" : "portalTerm.enrollmentTitle", { name: p.name })}
              body={p.term.body}
              height="h-64"
              label={t(many ? "portalTerm.acceptNamed" : "portalTerm.accept", { name: p.name })}
              hint={t("portalTerm.acceptHint")}
              checked={marks.has(enrollmentKey(p))}
              onChange={(on) => mark(enrollmentKey(p), on)}
            />
            {!p.imageUse.granted && (
              <Term
                title={t(many ? "portalTerm.imageTitleNamed" : "portalTerm.imageTitle", { name: p.name })}
                body={p.imageUse.body}
                height="max-h-32"
                label={t("portalTerm.imageUse", { name: p.name })}
                hint={t("portalTerm.imageUseHint")}
                checked={marks.has(imageKey(p))}
                onChange={(on) => mark(imageKey(p), on)}
              />
            )}
          </Fragment>
        ))}
        {keys.length > 1 && (
          <Button
            variant="secondary"
            className="min-h-11 self-start"
            disabled={busy}
            onClick={() => setMarks(new Set(keys))}
          >
            {t("portalTerm.acceptAll")}
          </Button>
        )}
        {failure === "generic" && (
          <ActionError error={cause} />
        )}
        <div className="flex items-center justify-between gap-2">
          <LogoutButton label={t("portalTerm.leave")} />
          <Button
            className="min-h-11"
            loading={busy}
            disabled={!pending.every((p) => marks.has(enrollmentKey(p)))}
            onClick={() => submit(pending)}
          >
            {t("portalTerm.submit")}
          </Button>
        </div>
      </div>
    );
  }
  let intro = t("portalTerm.introAdult", { org });
  if (many)
    intro = t("portalTerm.introMany", { count: term.data?.length });
  else if (link?.role === "GUARDIAN" && current)
    intro = `${firstName ? t("portalTerm.greeting", { name: firstName }) + " " : ""}${t("portalTerm.introGuardian", { student: current.name, org })}`;
  return (
    <>
      <header
        className="flex h-14 items-center gap-2 bg-sidebar px-4 text-sidebar-foreground md:hidden"
        data-testid="term-bar"
      >
        <OrgMark name={org} />
        <span className="truncate font-heading text-lg font-semibold uppercase tracking-wide">
          {org}
        </span>
      </header>
      <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-6 md:min-h-screen md:py-10">
        <div className="hidden items-center gap-2 md:flex">
          <OrgMark name={org} />
          <span className="font-heading text-lg font-semibold uppercase tracking-wide">
            {org}
          </span>
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("portalTerm.eyebrow")}
          </p>
          <PageHeader title={t("portalTerm.title")} subtitle={intro} />
        </div>
        {failure === "conflict" && (
          <p role="alert" className="text-sm text-danger-foreground">
            {t("portalTerm.errors.conflict")}
          </p>
        )}
        {body}
      </main>
    </>
  );
}
