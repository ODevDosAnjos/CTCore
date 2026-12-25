import { useEffect, useRef } from "react";
import { House, RefreshCw, TriangleAlert, WifiOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { platformContact } from "@/features/auth/SupportContact";
import { TraceCode } from "./TraceCode";

export type SystemProblem = "crash" | "down" | "offline";

/** RNF-61, nível 5: tela cheia com saída. No celular os botões ficam embaixo; o e-mail do suporte só com o servidor fora. */
export function SystemScreen({ problem, traceId, onRetry, onHome }: { problem: SystemProblem; traceId?: string; onRetry: () => void; onHome: () => void }) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  const Icon = problem === "offline" ? WifiOff : TriangleAlert;
  const email = platformContact().email;
  return (
    <main className="flex min-h-dvh flex-col items-center gap-6 px-4 py-6 sm:justify-center">
      <section role="alert" className="flex flex-1 flex-col items-center justify-center gap-3 text-center sm:flex-none">
        <span aria-hidden className="flex size-14 items-center justify-center rounded-card bg-danger text-danger-foreground">
          <Icon className="size-7" />
        </span>
        <h1 ref={heading} tabIndex={-1} className="font-heading text-2xl font-semibold uppercase tracking-wide outline-none">
          {t(`systemError.${problem}Title`)}
        </h1>
        <p className="max-w-prose text-muted-foreground">{t(`systemError.${problem}Text`)}</p>
        {problem === "down" && email && (
          <p className="text-sm">
            {t("systemError.support")}{" "}
            <a className="underline" href={`mailto:${email}`}>
              {email}
            </a>
          </p>
        )}
        {traceId && <TraceCode traceId={traceId} />}
      </section>
      <div className="flex w-full max-w-sm flex-col gap-3 sm:flex-row sm:justify-center">
        <Button size="lg" icon={<RefreshCw />} onClick={onRetry}>
          {t("states.retry")}
        </Button>
        <Button size="lg" variant="secondary" icon={<House />} onClick={onHome}>
          {t("systemError.home")}
        </Button>
      </div>
    </main>
  );
}
