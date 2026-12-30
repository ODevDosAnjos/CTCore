import { useState, type ReactNode } from "react";
import { CircleHelp, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { RowMenu } from "@/components/query/RowMenu";
import {
  EmptyState,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ModalityDot } from "@/components/ui/modality-dot";
import { ApiError } from "@/lib/api";
import { DeactivateModalityDialog, type Blocker } from "./DeactivateModalityDialog";
import { GraduationDialog } from "./GraduationDialog";
import { RequestModalityDialog } from "./RequestModalityDialog";
import { useModalities, type Modality } from "./useModalities";
import { ActionError } from "@/components/errors/ActionError";

const HEAD = "px-4 py-3 font-medium text-muted-foreground";
const CELL = "px-4 py-3 align-middle";
const list = (items: string[]) =>
  new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" }).format(items);

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <h2 className="font-heading text-[22px] font-semibold uppercase leading-none">{title}</h2>
      {children}
    </section>
  );
}

// RF-MOD-01 (issue 633): "2 unidades · 6 turmas · 84 alunos", no alcance do perfil (D1).
function useCounts() {
  const { t } = useTranslation();
  return (m: Modality) =>
    [
      t("modalities.counts.units", { count: m.offeredUnits.length }),
      t("modalities.counts.classes", { count: m.activeClasses }),
      t("modalities.counts.students", { count: m.activeStudents }),
    ].join(" · ");
}

function Own({
  items,
  onGraduation,
  onDeactivate,
}: {
  items: Modality[];
  onGraduation: (m: Modality) => void;
  onDeactivate: (m: Modality) => void;
}) {
  const { t } = useTranslation();
  const counts = useCounts();
  if (items.length === 0) return <p className="text-muted-foreground">{t("modalities.mineEmpty")}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {items.map((m) => (
        <li key={m.id}>
          <Card padding="compact" className="flex h-full flex-col">
            <div className="mb-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{m.name}</p>
                <p className="text-xs text-muted-foreground">{counts(m)}</p>
              </div>
              <RowMenu
                always
                label={t("modalities.menuLabel", { name: m.name })}
                actions={[{ key: "deactivate", label: t("modalities.deactivate"), danger: true, onSelect: () => onDeactivate(m) }]}
              />
            </div>
            <div className="mt-auto flex flex-wrap items-center gap-2">
              {m.graduationEnabled && <Badge tone="info">{t("modalities.graduationBadge", { count: m.levelCount })}</Badge>}
              {m.activeClasses === 0 && <Badge tone="neutral">{t("modalities.noClasses")}</Badge>}
              <div className="ml-auto">
                <Button writes variant="secondary" size="sm" onClick={() => onGraduation(m)}>
                  {t("modalities.graduation.button")}
                  <span className="sr-only"> {m.name}</span>
                </Button>
              </div>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

function Available({ items, onActivate }: { items: Modality[]; onActivate: (m: Modality) => void }) {
  const { t } = useTranslation();
  if (items.length === 0) return <p className="text-muted-foreground">{t("modalities.availableEmpty")}</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((m) => (
        <li key={m.id}>
          <Card padding="compact">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{m.name}</p>
                <p className="text-xs text-muted-foreground">{t("modalities.catalog")}</p>
              </div>
              <Button writes variant="ghost" size="sm" onClick={() => onActivate(m)}>
                <Plus aria-hidden />
                {t("modalities.activate")}
                <span className="sr-only"> {m.name}</span>
              </Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
}

// RF-MOD-01 (RN-MOD-02): o Administrador só consulta, numa tabela sem botões.
function ReadOnlyTable({ items, onGraduation }: { items: Modality[]; onGraduation: (m: Modality) => void }) {
  const { t } = useTranslation();
  return (
    <Card padding="none" className="overflow-hidden">
      <div className="relative overflow-x-auto">
        <table aria-label={t("modalities.tableLabel")} className="w-full text-left text-sm">
          <thead className="border-b border-divider bg-surface-soft">
            <tr>
              <th scope="col" className={HEAD}>{t("modalities.table.modality")}</th>
              <th scope="col" className={HEAD}>{t("modalities.table.graduation")}</th>
              <th scope="col" className={HEAD}>{t("modalities.table.units")}</th>
              <th scope="col" className={HEAD}>{t("modalities.table.status")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((m) => (
              <tr key={m.id} className="border-b border-divider last:border-b-0">
                <td className={`${CELL} font-medium`}>
                  {m.active ? (
                    <button type="button" className="rounded-sm underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => onGraduation(m)}>
                      <ModalityDot name={m.name} />
                    </button>
                  ) : (
                    <ModalityDot name={m.name} />
                  )}
                </td>
                <td className={CELL}>
                  {m.active
                    ? [m.graduationEnabled ? t("modalities.table.on") : t("modalities.table.off"), m.graduationEnabled && m.levelCount > 0 ? t("modalities.levels", { count: m.levelCount }) : null].filter(Boolean).join(" · ")
                    : t("modalities.table.none")}
                </td>
                <td className={CELL}>{m.offeredUnits.length > 0 ? list(m.offeredUnits) : t("modalities.table.none")}</td>
                <td className={CELL}>
                  <StatusBadge status={m.active ? "ACTIVE" : "INACTIVE"} label={m.active ? t("modalities.table.active") : t("modalities.table.available")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

// RF-MOD-01: Coordenador altera; Administrador só consulta (canManage). A barreira de dados é o servidor.
export function ModalitiesTab() {
  const { t } = useTranslation();
  const api = useModalities();
  const [asking, setAsking] = useState(false);
  const [grading, setGrading] = useState<Modality | null>(null);
  const [blocker, setBlocker] = useState<Blocker | null>(null);
  const toast = useToast();
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (!api.items) return <ErrorState onRetry={api.retry} />;
  const items = api.items;

  async function toggle(m: Modality) {
    try {
      await api.setActive(m.id, !m.active);
      toast.success(t(m.active ? "modalities.deactivated" : "modalities.activated", { name: m.name }));
    } catch (e) {
      if (e instanceof ApiError && e.code === "MODALITY_IN_USE") {
        const count = (name: string) => Number(e.fields.find((f) => f.field === name)?.message ?? "0");
        setBlocker({
          name: m.name,
          classes: e.fields.filter((f) => f.field === "class").map((f) => f.message),
          students: count("activeStudents"),
        });
        return;
      }
      toast.error(<ActionError plain error={e} />);
    }
  }

  const canManage = items.some((m) => m.canManage);
  return (
    <div className="flex flex-col gap-5">
      {items.length === 0 ? (
        <EmptyState
          title={t("modalities.emptyTitle")}
          text={t("modalities.emptyText")}
        />
      ) : canManage ? (
        <>
          <Section title={t("modalities.mine")}>
            <Own
              items={items.filter((m) => m.active)}
              onGraduation={setGrading}
              onDeactivate={toggle}
            />
          </Section>
          <Section title={t("modalities.available")}>
            <Available items={items.filter((m) => !m.active)} onActivate={toggle} />
          </Section>
        </>
      ) : (
        <>
          <Banner tone="info">{t("modalities.readOnlyBanner")}</Banner>
          <ReadOnlyTable
            items={items}
            onGraduation={setGrading}
          />
        </>
      )}
      {canManage && (
        <div className="flex justify-end">
          <Button writes variant="ghost" onClick={() => setAsking(true)}>
            <CircleHelp aria-hidden />
            {t("modalities.notFound")}
          </Button>
        </div>
      )}
      <GraduationDialog
        modality={grading}
        onClose={() => setGrading(null)}
        onSaved={(id, saved) => {
          api.setGraduationEnabled(id, saved.enabled, saved.levels.length);
          setGrading(null);
          toast.success(t("modalities.graduation.saved"));
        }}
      />
      <DeactivateModalityDialog blocker={blocker} onClose={() => setBlocker(null)} />
      <RequestModalityDialog
        open={asking}
        onClose={() => setAsking(false)}
        onSend={async (name, note) => {
          await api.sendRequest(name, note);
          toast.success(t("modalities.dialog.sent"));
        }}
      />
    </div>
  );
}
