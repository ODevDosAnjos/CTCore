import { useTranslation } from "react-i18next";
import { CARD_TITLE, Card } from "@/components/Card";
import { RowCard } from "@/components/query/RowCard";
import { useBelowSm } from "@/components/query/useBelowSm";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Tone } from "@/components/ui/status-tone";
import { formatDateTime } from "@/lib/format";
import type { AccountActivityItem, AccountActivityResult } from "./useAccount";

const TONE: Record<AccountActivityResult, Tone> = {
  SIGNED_IN: "ok",
  SESSION_REPLACED: "info",
  WRONG_PASSWORD: "warn",
  WRONG_CODE: "warn",
  WRONG_EMAIL_CODE: "warn",
  LOCKED: "danger",
};

// RN-ACE-25: acessos da conta nos últimos 30 dias; numa linha que a pessoa não reconhece, "Não fui eu" abre a troca de senha (D5).
export function RecentActivity({
  status,
  items,
  reload,
  onNotMe,
  portal = false,
}: {
  status: "loading" | "ready" | "error";
  items: AccountActivityItem[];
  reload: () => void;
  onNotMe: () => void;
  portal?: boolean;
}) {
  const { t } = useTranslation();
  const narrow = useBelowSm();

  const place = (a: AccountActivityItem) => [a.city ?? t("account.activity.unknownPlace"), a.ip].filter(Boolean).join(" · ");
  const result = (a: AccountActivityItem) => <Badge tone={TONE[a.result]}>{t(`account.activity.results.${a.result}`)}</Badge>;
  const notMe = (a: AccountActivityItem) => (
    <Button variant="ghost" onClick={onNotMe} aria-label={t("account.activity.notMeLabel", { device: a.device, at: formatDateTime(a.at) })}>
      {t("account.activity.notMe")}
    </Button>
  );

  return (
    <Card title={t("account.activity.title")} heading="h2" titleClassName={portal ? CARD_TITLE : undefined}>
      {status === "loading" ? (
        <LoadingState />
      ) : status === "error" ? (
        <ErrorState onRetry={reload} />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("account.activity.empty")}</p>
      ) : narrow ? (
        <ul aria-label={t("account.activity.title")} className="divide-y">
          {items.map((a, i) => (
            <li key={`${a.at}-${i}`} className="py-3">
              <RowCard
                title={a.device}
                meta={
                  <>
                    <span>{formatDateTime(a.at)}</span>
                    <span>{place(a)}</span>
                  </>
                }
                badge={result(a)}
                action={notMe(a)}
              />
            </li>
          ))}
        </ul>
      ) : (
        // Entre 640 px e a tela larga a coluna pode ficar estreita: a tabela rola dentro do cartão, nunca a página.
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">{t("account.activity.when")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{t("account.activity.result")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{t("account.activity.device")}</th>
                <th scope="col" className="py-2 pr-3 font-medium">{t("account.activity.place")}</th>
                <th scope="col" className="py-2"><span className="sr-only">{t("account.activity.actions")}</span></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((a, i) => (
                <tr key={`${a.at}-${i}`}>
                  <td className="whitespace-nowrap py-2 pr-3">{formatDateTime(a.at)}</td>
                  <td className="py-2 pr-3">{result(a)}</td>
                  <td className="py-2 pr-3 font-medium">{a.device}</td>
                  <td className="py-2 pr-3 text-muted-foreground">{place(a)}</td>
                  <td className="py-2 text-right">{notMe(a)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
