import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { fetchSeatPrice } from "@/features/users/useUsers";
import { ApiError } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { setTeacherManagement, type TeacherDetail } from "./useTeachers";
import { ActionError } from "@/components/errors/ActionError";

const KNOWN = ["FORBIDDEN", "CONFLICT", "LAST_UNIT_ADMINISTRATOR", "STAFF_LIMIT_REACHED", "VALIDATION_ERROR", "NOT_FOUND"];

export type ManagementTarget = { unitId: string; name: string; enabled: boolean };

// RN-ACE-27: janela antes de ligar ou desligar "Também faz gestão nesta unidade". O valor da vaga vem do servidor (RN-ASS-20).
export function ManagementSwitchDialog({ teacher, target, onClose, onDone }: { teacher: TeacherDetail; target: ManagementTarget | null; onClose: () => void; onDone: () => void }) {
  if (!target) return null;
  return <Body key={`${teacher.id}-${target.unitId}`} teacher={teacher} target={target} onClose={onClose} onDone={onDone} />;
}

type Price = { tick: number; cents?: number };

function Body({ teacher, target, onClose, onDone }: { teacher: TeacherDetail; target: ManagementTarget; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const turningOn = !target.enabled;
  const [tick, setTick] = useState(0);
  const [price, setPrice] = useState<Price>();
  const [form, setForm] = useState<ReactNode>();

  useEffect(() => {
    if (!turningOn) return;
    let alive = true;
    fetchSeatPrice().then(
      (cents) => alive && setPrice({ tick, cents }),
      () => alive && setPrice({ tick }),
    );
    return () => {
      alive = false;
    };
  }, [turningOn, tick]);
  const current = price?.tick === tick ? price : undefined;
  const cents = current?.cents;

  async function confirm() {
    setForm(undefined);
    try {
      await setTeacherManagement(teacher.id, target.unitId, turningOn);
    } catch (e) {
      setForm(e instanceof ApiError && KNOWN.includes(e.code) ? t(`teachers.panel.management.errors.${e.code}`) : <ActionError plain error={e} />);
      throw e; // a janela segue aberta
    }
    onDone();
  }

  const k = turningOn ? "teachers.panel.management.enable" : "teachers.panel.management.disable";
  const items = turningOn
    ? cents === undefined
      ? []
      : [t("teachers.panel.management.enable.cost", { value: formatCurrency(cents) }), t("teachers.panel.management.enable.twoStep"), t("teachers.panel.management.enable.noRefund")]
    : [t("teachers.panel.management.disable.noRefund")];

  return (
    <ConfirmDialog
      open
      onOpenChange={(o) => !o && onClose()}
      tone={turningOn ? undefined : "danger"}
      scrim="canvas"
      size="md"
      title={t(`${k}.title`, { unit: target.name })}
      summary={t(`${k}.summary`, { name: teacher.name })}
      summaryItems={items}
      confirmLabel={t(`${k}.confirmYes`)}
      confirmDisabled={turningOn && cents === undefined}
      onConfirm={confirm}
    >
      <div className="flex flex-col gap-3" aria-busy={turningOn && !current}>
        {turningOn && !current && <LoadingState />}
        {turningOn && current && cents === undefined && <ErrorState onRetry={() => setTick((n) => n + 1)} />}
        {form && <Banner tone="danger">{form}</Banner>}
      </div>
    </ConfirmDialog>
  );
}
