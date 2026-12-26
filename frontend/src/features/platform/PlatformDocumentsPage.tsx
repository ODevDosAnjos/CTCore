import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { DataTable, type Column } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { useBelowSm } from "@/components/query/useBelowSm";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { formatDate } from "@/lib/format";
import { PlatformDocumentDialog } from "./PlatformDocumentDialog";
import { EMAIL_KINDS, LEGAL_KINDS, usePlatformDocuments, type DocumentKind, type DocumentSummary } from "./usePlatformDocuments";

const REACCEPT: Record<(typeof LEGAL_KINDS)[number], "coordinators" | "none" | "organization"> = {
  TERMS: "coordinators",
  DPA: "coordinators",
  PRIVACY: "none",
  ENROLLMENT: "organization",
  IMAGE_USE: "organization",
};

// RF-PNL-07: Plataforma › Modelos, só o Dono (o servidor é a barreira). A moldura é da rota-pai (PlatformShell).
export function PlatformDocumentsPage() {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const q = usePlatformDocuments();
  const [editing, setEditing] = useState<DocumentKind | null>(null);

  const name = (d: DocumentSummary) => t(`platform.documents.names.${d.kind}`);
  const published = (d: DocumentSummary) => (d.publishedAt ? formatDate(d.publishedAt) : t("platform.documents.initial"));
  const reaccept = (d: DocumentSummary) => t(`platform.documents.reaccept.${REACCEPT[d.kind as keyof typeof REACCEPT]}`);
  const edit = (d: DocumentSummary) => (
    <Button variant="secondary" size="sm" aria-label={t("platform.documents.editName", { name: name(d) })} onClick={() => setEditing(d.kind)}>
      {t("platform.documents.edit")}
    </Button>
  );
  const columns = (email: boolean): Column<DocumentSummary>[] => [
    { key: "name", label: t("platform.documents.columns.name"), render: (d) => <span className="font-bold">{name(d)}</span> },
    { key: "version", label: t("platform.documents.columns.version"), render: (d) => d.version },
    { key: "published", label: t("platform.documents.columns.published"), render: published },
    ...(email ? [] : [{ key: "reaccept", label: t("platform.documents.columns.reaccept"), render: reaccept }]),
    { key: "edit", label: t("platform.documents.edit"), hideLabel: true, align: "end" as const, render: edit },
  ];
  const list = (rows: DocumentSummary[], email: boolean) =>
    narrow ? (
      <ul className="flex flex-col gap-3">
        {rows.map((d) => (
          <li key={d.kind}>
            <Card>
              <RowCard
                title={name(d)}
                meta={
                  <>
                    <span>{`${t("platform.documents.columns.version")} ${d.version} · ${published(d)}`}</span>
                    {!email && <span>{`${t("platform.documents.columns.reaccept")}: ${reaccept(d)}`}</span>}
                  </>
                }
                action={edit(d)}
              />
            </Card>
          </li>
        ))}
      </ul>
    ) : (
      <Card>
        <DataTable columns={columns(email)} rows={rows} rowKey={(d) => d.kind} order="" onOrder={() => {}} />
      </Card>
    );

  let body: React.ReactNode;
  if (q.status === "forbidden") body = <ForbiddenState variant="card" />;
  else if (q.status === "loading") body = <LoadingState variant="card" />;
  else if (q.status !== "ready" || !q.data) body = <ErrorState variant="card" onRetry={q.reload} />;
  else {
    const of = (kinds: readonly DocumentKind[]) => q.data!.items.filter((d) => kinds.includes(d.kind));
    body = (
      <>
        {list(of(LEGAL_KINDS), false)}
        <h2 className="text-lg font-semibold">{t("platform.documents.emails")}</h2>
        {list(of(EMAIL_KINDS), true)}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("platform.documents.title")} />
      {body}
      {editing && <PlatformDocumentDialog kind={editing} onClose={() => setEditing(null)} onSaved={q.reload} />}
    </div>
  );
}
