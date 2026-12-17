import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CARD_TITLE, Card } from "@/components/Card";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import { deletionCase, useAccountDeletion } from "./useAccountDeletion";

// RF-LGP-02: cartão "Excluir minha conta" do portal, com os quatro estados; o pedido sai pela janela.
export function DeleteAccountCard() {
  const { t } = useTranslation();
  const q = useAccountDeletion();
  const [open, setOpen] = useState(false);
  const title = t("account.deletion.title");
  const status = q.error instanceof ApiError ? q.error.status : 0;

  let body;
  if (q.data === undefined && !q.isError) body = <LoadingState text={t("account.deletion.loading")} />;
  else if (q.data === undefined) body = status === 403 ? <ForbiddenState /> : <ErrorState onRetry={() => void q.refetch()} />;
  else if (q.data.organizations.length === 0) body = <EmptyState title={t("account.deletion.empty.title")} text={t("account.deletion.empty.text")} />;
  else {
    const orgs = q.data.organizations;
    const allRequested = orgs.every((o) => o.request);
    body = (
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{allRequested ? t("account.deletion.allPending") : t("account.deletion.intro")}</p>
        {allRequested && (
          <ul aria-label={title} className="divide-y text-sm">
            {orgs.map((o) => (
              <li key={o.organizationId} className="py-2">
                <p className="break-words font-semibold">{o.name}</p>
                <p className="text-muted-foreground">{deletionCase(o, t)}</p>
              </li>
            ))}
          </ul>
        )}
        {!allRequested && (
          <Button variant="danger" onClick={() => setOpen(true)}>
            {t("account.deletion.open")}
          </Button>
        )}
        {open && <DeleteAccountDialog organizations={orgs} onClose={() => setOpen(false)} />}
      </div>
    );
  }

  return (
    <Card heading="h2" title={title} titleClassName={CARD_TITLE}>
      {body}
    </Card>
  );
}
