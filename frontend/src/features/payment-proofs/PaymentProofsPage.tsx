import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import type { Query } from "@/components/query/QueryPage";
import { useBelowSm } from "@/components/query/useBelowSm";
import { Person } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { SupportLink } from "@/features/auth/SupportContact";
import { ReadOnlyFree } from "@/features/subscription/ReadOnlyContext";
import { useSelectedUnit, useUnitScope } from "@/features/units/UnitScopeProvider";
import { formatCurrency } from "@/lib/format";
import { groupProofs, type ProofGroup } from "./groupProofs";
import { ConfirmProofDialog, RefuseProofDialog } from "./ProofDialogs";
import { ProofFeatured } from "./ProofFeatured";
import { ProofCard, useSentDay, type Decision } from "./ProofRows";
import { ProofReviewDialog } from "./ProofReviewDialog";
import { fetchPendingProofs } from "./usePaymentProofs";

function Content() {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const day = useSentDay();
  const scope = useUnitScope();
  const { unitId } = useSelectedUnit();
  const [version, setVersion] = useState(0);
  const [featured, setFeatured] = useState<ProofGroup>();
  const [decision, setDecision] = useState<Decision>();
  const [reviewing, setReviewing] = useState<ProofGroup>();
  const reload = () => setVersion((n) => n + 1);
  const handlers = { onDecide: setDecision, onReview: setReviewing };

  // O servidor pagina por envio; aqui só se agrupa o comprovante de várias cobranças (D7).
  // No computador o primeiro da fila (página 1) vai em destaque e o resto na tabela; no celular todos viram cartões.
  const fetchPage = useCallback(
    async (q: Query) => {
      void version;
      const data = await fetchPendingProofs(q.pagina, q.tamanho, unitId);
      const groups = groupProofs(data.items);
      const top = narrow || q.pagina !== 1 ? undefined : groups[0];
      setFeatured(top);
      const rows = top ? groups.slice(1) : groups;
      // Só o destaque na fila: a lista fica vazia, sem rodapé.
      return { rows, total: rows.length === 0 && q.pagina === 1 ? 0 : data.total };
    },
    [version, unitId, narrow],
  );

  const columns: Column<ProofGroup>[] = [
    { key: "student", label: t("paymentProofs.columns.student"), render: (g) => <Person name={g.studentName} size="sm" /> },
    { key: "reference", label: t("paymentProofs.columns.reference"), render: (g) => <span className="break-words">{g.label}</span> },
    { key: "amount", label: t("paymentProofs.columns.amount"), numeric: true, render: (g) => <span className="whitespace-nowrap tabular-nums">{formatCurrency(g.totalCents)}</span> },
    { key: "sentAt", label: t("paymentProofs.columns.sentAt"), render: (g) => day(g.sentAt) },
    {
      key: "actions",
      label: t("paymentProofs.columns.actions"),
      hideLabel: true,
      render: (g) => (
        <span className="flex justify-end">
          <Button writes variant="outline" className="min-h-11" aria-label={t("paymentProofs.actions.reviewFor", { student: g.studentName })} onClick={() => setReviewing(g)}>
            {t("paymentProofs.actions.review")}
          </Button>
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("paymentProofs.title")} />
      {!narrow && <p className="text-muted-foreground">{t("paymentProofs.intro")}</p>}
      {featured && <ProofFeatured group={featured} {...handlers} />}
      {scope.status !== "loading" && (
        <ListPage
          cacheKey="payment-proofs"
          search={false}
          header={() =>
            featured ? (
              <h2 id="proofs-waiting" className="font-heading text-2xl font-semibold uppercase">
                {t("paymentProofs.waiting")}
              </h2>
            ) : null
          }
          columns={columns}
          cards={(g) => <ProofCard group={g} {...handlers} />}
          fetchPage={fetchPage}
          rowKey={(g) => g.key}
          onRowClick={setReviewing}
          errorTitle={t("charges.errorTitle")}
          errorText={t("charges.errorText")}
          errorSecondary={<SupportLink />}
          texts={{ emptyTitle: featured ? t("paymentProofs.noOthers") : t("paymentProofs.emptyTitle"), emptyText: featured ? undefined : t("paymentProofs.emptyText") }}
        />
      )}
      {decision?.mode === "confirm" && <ConfirmProofDialog proof={decision.proof} onClose={() => setDecision(undefined)} onDone={reload} />}
      {decision?.mode === "refuse" && <RefuseProofDialog proof={decision.proof} onClose={() => setDecision(undefined)} onDone={reload} />}
      {reviewing && <ProofReviewDialog group={reviewing} onClose={() => setReviewing(undefined)} onDone={reload} />}
    </div>
  );
}

// RF-COB-05: comprovantes de Pix na chave em conferência; a barreira de dados é o servidor (403 vira "sem permissão" na própria tela).
export function PaymentProofsPage() {
  // RN-ASS-28: a tela só confirma e recusa comprovante, que seguem livres com a assinatura em Somente leitura.
  return (
    <ReadOnlyFree>
      <Content />
    </ReadOnlyFree>
  );
}
