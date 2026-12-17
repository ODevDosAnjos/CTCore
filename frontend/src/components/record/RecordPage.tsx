import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { LastChange, type LastChangeValue } from "@/components/LastChange";
import { RowMenu, type RowAction } from "@/components/query/RowMenu";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, type TabItem } from "@/components/ui/tabs";

/**
 * Modelo de Ficha (RNF-59, issue 893): cabeçalho com foto, nome e selos; uma ação visível e as demais no "⋯" (a destrutiva por último);
 * abas só com o que se aplica; "Última alteração" como última linha. A ficha monta só o conteúdo; ação sem permissão ou sem sentido não entra em `actions`.
 */
export function RecordPage({
  avatar,
  title,
  subtitle,
  badges,
  primaryAction,
  actions = [],
  destructive,
  notice,
  tabsLabel,
  tabs,
  tab,
  onTabChange,
  lastChange,
  children,
}: {
  avatar: ReactNode;
  title: string;
  subtitle?: string;
  badges?: ReactNode;
  /** A única ação visível; ausente quando a pessoa não edita. */
  primaryAction?: ReactNode;
  /** Vão para o "⋯" (nome acessível "Ações de <título>"); sem nenhuma, o menu não aparece. */
  actions?: RowAction[];
  /** A ação destrutiva (ex.: Inativar): o modelo reserva o lugar dela, sempre por último e em vermelho; ausente enquanto ela não existe (RNF-57). */
  destructive?: RowAction;
  /** Aviso entre o cabeçalho e as abas (ex.: visão do Professor). */
  notice?: ReactNode;
  tabsLabel: string;
  tabs: TabItem[];
  tab: string;
  onTabChange: (id: string) => void;
  /** `undefined` não mostra a linha (quem não vê o histórico); nulo mostra "Ainda sem alterações". */
  lastChange?: LastChangeValue | null;
  /** Diálogos da ficha. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const all = destructive ? [...actions, { ...destructive, danger: true }] : actions;
  const hasActions = !!primaryAction || all.length > 0;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-4">
        {avatar}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <PageHeader
            title={title}
            subtitle={subtitle}
            actions={
              hasActions && (
                <>
                  {primaryAction}
                  <RowMenu actions={all} label={t("record.actionsOf", { name: title })} always />
                </>
              )
            }
          />
          {badges && <div className="flex flex-wrap gap-2">{badges}</div>}
        </div>
      </div>
      {notice}
      <Tabs label={tabsLabel} tabs={tabs} value={tab} onValueChange={onTabChange} />
      {lastChange !== undefined && <LastChange value={lastChange} />}
      {children}
    </div>
  );
}
