import { useTranslation } from "react-i18next";
import { CARD_TITLE, Card } from "@/components/Card";
import { ActionError } from "@/components/errors/ActionError";
import { RowCard } from "@/components/query/RowCard";
import { RelativeDate } from "@/components/RelativeDate";
import { ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useTrustedComputers } from "./useAccount";

// RN-ACE-31: computadores que entram só com a senha. Tirar um só reduz acesso, então não há janela de confirmação.
export function TrustedComputersSection({ portal = false }: { portal?: boolean }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { status, items, reload } = useTrustedComputers();

  async function forget(id: string) {
    try {
      await api<void>(`/auth/trusted-computers/${id}`, { method: "DELETE" });
      toast.success(t("account.trustedComputers.forgotten"));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    }
    reload();
  }

  return (
    <Card title={t("account.trustedComputers.title")} heading="h2" titleClassName={portal ? CARD_TITLE : undefined}>
      {status === "loading" ? (
        <LoadingState />
      ) : status === "error" ? (
        <ErrorState onRetry={reload} />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("account.trustedComputers.empty")}</p>
      ) : (
        <ul aria-label={t("account.trustedComputers.title")} className="divide-y">
          {items.map((c) => (
            <li key={c.id} className="py-3">
              <RowCard
                title={c.device}
                meta={
                  <>
                    <span>{t("account.trustedComputers.until", { date: formatDate(c.expiresAt) })}</span>
                    <span>
                      {c.lastUsedAt ? (
                        <>
                          {t("account.trustedComputers.lastUse")}: <RelativeDate value={c.lastUsedAt} />
                        </>
                      ) : (
                        t("account.trustedComputers.neverUsed")
                      )}
                    </span>
                  </>
                }
                badge={c.current && <Badge tone={portal ? "ok" : "info"}>{t("account.trustedComputers.current")}</Badge>}
                action={
                  <Button variant="secondary" onClick={() => void forget(c.id)} aria-label={t("account.trustedComputers.forgetOne", { device: c.device })}>
                    {t("account.trustedComputers.forget")}
                  </Button>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
