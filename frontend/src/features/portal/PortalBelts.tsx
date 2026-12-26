import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { Badge } from "@/components/ui/badge";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { ModalityDot } from "@/components/ui/modality-dot";
import { formatDate } from "@/lib/format";
import type { HomeBelt } from "./usePortalHome";

// RF-POR-02, RN-GRA-04: a faixa atual por modalidade, "Nova" nos 14 dias seguintes ao registro. Sem progresso de graduação (RN-POR-09).
export function PortalBelts({ items, heading = "h2", labelledBy }: { items: HomeBelt[]; heading?: "h2" | "h3"; labelledBy?: string }) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <Card heading={heading} labelledBy={labelledBy} title={t("portalHome.belts.title")}>
      <ul className="flex flex-col divide-y">
        {items.map((b) => (
          <li key={b.modality.id} className="flex flex-col gap-1 py-3">
            <div className="flex items-center justify-between gap-2">
              <ModalityDot name={b.modality.name} className="text-sm font-medium" />
              {b.isNew && <Badge tone="info">{t("portalHome.belts.new")}</Badge>}
            </div>
            <GraduationBelt name={b.levelName} color={b.color} secondaryColor={b.secondaryColor} degree={b.degree} label={t("portalHome.belts.grade", { level: b.levelName.toLowerCase(), count: b.degree })} />
            {b.achievedOn && <p className="text-sm text-muted-foreground">{t("portalHome.belts.since", { date: formatDate(b.achievedOn) })}</p>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
