import { Bell } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { ALL, useUnitScope } from "@/features/units/UnitScopeProvider";
import { Popover } from "@/components/ui/popover";
import { NotificationPanel } from "./NotificationPanel";
import { useUnreadCount } from "./useNotifications";

// RF-NOT-01: sino da barra superior com o contador (99+ acima de 99; sem número em zero). Perfil sem sino (403): não aparece.
export function BellButton() {
  const { t } = useTranslation();
  const { selected } = useUnitScope();
  // RN-NOT-08: com uma unidade escolhida, lista e contador seguem ela; em "Todas as unidades", sem filtro e com o nome da unidade nos itens.
  const unitId = selected && selected !== ALL ? selected : undefined;
  const { count, forbidden, refresh, setCount } = useUnreadCount(unitId);
  if (forbidden) return null;
  const shown = count > 99 ? "99+" : String(count);
  return (
    <Popover
      label={t("notifications.title")}
      sheet
      onOpenChange={(v) => !v && refresh()}
      trigger={(p) => (
        <Button
          {...p}
          variant="ghost"
          size="icon"
          className="relative min-h-11 min-w-11"
          aria-label={count > 0 ? t("notifications.bell.withCount", { count: shown }) : t("notifications.bell.label")}
        >
          <Bell aria-hidden="true" />
          {count > 0 && (
            // Dentro da caixa do botão (nunca fora dela): o número inteiro, inclusive "99+", sem ser cortado pela borda de cima (defeito 8, issue 891).
            <span aria-hidden="true" data-testid="bell-count" className="absolute right-0 top-0 inline-flex h-5 min-w-5 items-center justify-center whitespace-nowrap rounded-full bg-danger px-1 text-xs font-semibold leading-none text-danger-foreground">
              {shown}
            </span>
          )}
        </Button>
      )}
    >
      {(close, dismiss) => <NotificationPanel onClose={close} onBack={dismiss} onUnread={setCount} unitId={unitId} showUnit={selected === ALL} />}
    </Popover>
  );
}
