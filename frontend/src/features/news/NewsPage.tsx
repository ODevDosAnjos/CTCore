import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Section } from "@/components/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { useSession } from "@/features/auth/SessionProvider";
import { formatDate } from "@/lib/format";
import { parseContent, newsContent, type NewsContent } from "./content";
import { SuggestionsTab } from "./SuggestionsTab";
import { newsTabs } from "./tabs";
import { useNewsSeen } from "./useNewsSeen";

// RF-AJU-04: notas por data e área, sem número de versão; o que está previsto vai em Em breve, sem data.
// `source`: o conteúdo cru (o arquivo versionado); só os testes passam outro.
export function NewsPage({ source }: { source?: unknown }) {
  const { t } = useTranslation();
  const { state } = useSession();
  const [attempt, setAttempt] = useState(0);
  const parsed = useMemo<NewsContent | null>(() => {
    if (source === undefined) return newsContent;
    try {
      return parseContent(source);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `attempt` refaz a leitura
  }, [source, attempt]);
  useNewsSeen(parsed);
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const ids = newsTabs(role, { suggestions: true });
  const [tab, setTab] = useTabParam(ids);

  const area = (id: string) => t(id === "other" ? "news.areas.other" : `menu.groups.${id}`);
  const empty = <EmptyState variant="card" title={t("news.empty.title")} text={t("news.empty.text")} />;
  const list = (items: { id: string; area: string; title: string; text: string; date?: string }[]) =>
    items.length === 0 ? (
      empty
    ) : (
      <ul className="flex flex-col gap-3">
        {items.map((i) => (
          <li key={i.id}>
            <Section title={i.title} heading="h2" action={i.date ? undefined : <Badge tone="info">{t("news.upcoming")}</Badge>}>
              <p className="text-xs text-muted-foreground">{i.date ? `${formatDate(i.date)} · ${area(i.area)}` : area(i.area)}</p>
              <p className="mt-1 text-sm">{i.text}</p>
            </Section>
          </li>
        ))}
      </ul>
    );

  let body;
  if (state.status !== "ready") body = <LoadingState />;
  else if (!parsed) body = <ErrorState variant="card" onRetry={() => setAttempt((n) => n + 1)} />;
  else
    body = (
      <Tabs
        label={t("news.tabs.label")}
        value={tab}
        onValueChange={setTab}
        tabs={ids.map((id) => ({
          id,
          label: t(`news.tabs.${id}`),
          content: id === "novidades" ? list(parsed.novidades) : id === "em-breve" ? list(parsed.emBreve) : <SuggestionsTab />,
        }))}
      />
    );
  return (
    <div className="space-y-4">
      <PageHeader title={t("news.title")} subtitle={t("news.subtitle")} />
      {body}
    </div>
  );
}
