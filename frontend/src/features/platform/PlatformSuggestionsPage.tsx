import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import type { Column } from "@/components/query/DataTable";
import { ListPage } from "@/components/query/ListPage";
import { RowCard } from "@/components/query/RowCard";
import { Select } from "@/components/ui/field";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { SUGGESTION_AREAS, SUGGESTION_STATUSES } from "@/features/news/suggestionFormat";
import { formatDate } from "@/lib/format";
import { changeSuggestionStatus, fetchPlatformSuggestions, type PlatformSuggestionRow } from "./usePlatformSuggestions";
import { ActionError } from "@/components/errors/ActionError";

// RF-PNL-13: Plataforma › Sugestões. Lista as sugestões de todas as organizações (a organização, nunca a pessoa) e troca a situação na linha.
// Filtros de situação e de área no endereço (RNF-56). A moldura é da rota-pai (PlatformShell); o servidor é a barreira.
export function PlatformSuggestionsPage() {
  const { t } = useTranslation();
  const toast = useToast();
  const [version, setVersion] = useState(0);

  async function change(row: PlatformSuggestionRow, status: string) {
    try {
      await changeSuggestionStatus(row.id, status);
      toast.success(t("platform.suggestions.changed"));
    } catch (e) {
      toast.error(<ActionError plain error={e} />);
    }
    setVersion((v) => v + 1);
  }

  const picker = (r: PlatformSuggestionRow) => (
    <Select
      className="min-h-11 w-auto"
      aria-label={t("platform.suggestions.statusFor", { organization: r.organizationName })}
      value={r.status}
      onChange={(e) => void change(r, e.target.value)}
    >
      {SUGGESTION_STATUSES.map((s) => (
        <option key={s} value={s}>
          {t(`news.suggestions.status.${s}`)}
        </option>
      ))}
    </Select>
  );

  const text = (r: PlatformSuggestionRow) => <span className="whitespace-pre-line break-words">{r.text}</span>;
  const columns: Column<PlatformSuggestionRow>[] = [
    { key: "organization", label: t("platform.suggestions.columns.organization"), render: (r) => <span className="break-words font-bold">{r.organizationName}</span> },
    { key: "area", label: t("platform.suggestions.columns.area"), render: (r) => t(`menu.groups.${r.area}`) },
    { key: "text", label: t("platform.suggestions.columns.text"), render: text },
    { key: "createdAt", label: t("platform.suggestions.columns.date"), render: (r) => formatDate(r.createdAt) },
    { key: "status", label: t("platform.suggestions.columns.status"), render: picker },
  ];
  const card = (r: PlatformSuggestionRow) => (
    <RowCard
      title={r.organizationName}
      meta={
        <>
          <span>{`${t(`menu.groups.${r.area}`)} · ${formatDate(r.createdAt)}`}</span>
          {text(r)}
        </>
      }
      action={picker(r)}
    />
  );
  const sections = (t: TFunction) => [
    { key: "situacao", label: t("platform.suggestions.filters.status"), single: true, options: SUGGESTION_STATUSES.map((s) => ({ id: s, name: t(`news.suggestions.status.${s}`) })) },
    { key: "area", label: t("platform.suggestions.filters.area"), single: true, options: SUGGESTION_AREAS.map((a) => ({ id: a, name: t(`menu.groups.${a}`) })) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <ListPage
        cacheKey="platform-suggestions"
        key={version}
        header={() => <PageHeader title={t("platform.suggestions.title")} />}
        search={false}
        cards={card}
        columns={columns}
        fetchPage={fetchPlatformSuggestions}
        rowKey={(r) => r.id}
        filterKeys={["situacao", "area"]}
        sections={sections(t)}
        texts={{ emptyTitle: t("platform.suggestions.emptyTitle"), emptyText: t("platform.suggestions.emptyText") }}
      />
    </div>
  );
}
