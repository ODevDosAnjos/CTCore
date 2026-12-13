import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { hrefOf } from "@/routes";
import type { TFunction } from "i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { StatusBadge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { RecordPage } from "@/components/record/RecordPage";
import { RecordField, RecordFields, RecordSection } from "@/components/record/RecordSection";
import type { RowAction } from "@/components/query/RowMenu";
import { useTabParam } from "@/components/ui/useTabParam";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { useToast } from "@/components/ui/toast";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PersonAvatar } from "@/components/ui/person-row";
import { WhatsAppButton } from "@/components/whatsapp";
import { usePermissions } from "@/features/permissions/usePermissions";
import { formatDateTime } from "@/lib/format";
import { DeactivateTeacherDialog } from "./DeactivateTeacherDialog";
import { GrantAccessDialog } from "./GrantAccessDialog";
import { ManagementSwitchDialog, type ManagementTarget } from "./ManagementSwitchDialog";
import { RemoveTeacherAccessDialog } from "./RemoveTeacherAccessDialog";
import { resendTeacherInvite, useTeacher, type TeacherDetail } from "./useTeachers";

// "19:30" vira "19h30"; hora cheia perde os minutos ("10:00" vira "10h").
const hour = (hhmm: string) => hhmm.replace(/^0/, "").replace(":00", "h").replace(":", "h");

// Horários da turma agrupados pelo início: "Seg, Qua e Sex 19h30".
function schedule(t: TFunction, slots: { weekday: number; startsAt: string }[]) {
  const byStart = new Map<string, string[]>();
  for (const s of [...slots].sort((a, b) => a.weekday - b.weekday)) byStart.set(s.startsAt, [...(byStart.get(s.startsAt) ?? []), t(`classes.weekdays.${s.weekday}`)]);
  return [...byStart].map(([start, days]) => `${days.length > 1 ? `${days.slice(0, -1).join(", ")} e ${days.at(-1)}` : days[0]} ${hour(start)}`).join(" · ");
}

function Panel({ teacher, onRefresh }: { teacher: TeacherDetail; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const [granting, setGranting] = useState(false);
  const [deactivating, setDeactivating] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [switching, setSwitching] = useState<ManagementTarget | null>(null);
  const navigate = useNavigate();
  const { search } = useLocation();
  const { permissions } = usePermissions();
  const canWrite = !!permissions && permissions.TEACHERS !== "NONE";
  const toast = useToast();

  async function resend() {
    try {
      await resendTeacherInvite(teacher.id);
      toast.success(t("teachers.panel.resendDone"));
    } catch {
      toast.error(t("teachers.panel.resendError"));
    }
  }

  const [aba, setAba] = useTabParam(["resumo", "turmas"]);
  const subtitle = [
    t("teachers.panel.role"),
    teacher.units.map((u) => u.name).join(", ") || null,
    t(`teachers.panel.accessShort.${teacher.access}`),
    teacher.lastAccessAt ? t("teachers.panel.lastAccess", { when: formatDateTime(teacher.lastAccessAt) }) : null,
  ]
    .filter(Boolean)
    .join(" · ");

  // R2, R4 (issue 893): "Editar" fica visível e o resto no "⋯", a destrutiva por último; sem permissão ou fora do estado a ação não entra (RNF-57).
  const manage = canWrite && teacher.status === "ACTIVE";
  const actions: RowAction[] = [];
  if (manage && (teacher.access === "NONE" || teacher.access === "ENDED")) actions.push({ key: "grant", label: t("teachers.panel.grant.button"), onSelect: () => setGranting(true) });
  if (manage && teacher.access === "PENDING") actions.push({ key: "resend", label: t("teachers.panel.resend"), onSelect: () => void resend() });
  if (manage && (teacher.access === "ACTIVE" || teacher.access === "PENDING")) actions.push({ key: "remove", label: t("teachers.panel.removeAccess.button"), onSelect: () => setRemoving(true) });
  if (manage) actions.push({ key: "deactivate", label: t("teachers.panel.deactivate"), danger: true, onSelect: () => setDeactivating(true) });

  const hasAccess = teacher.access === "ACTIVE" || teacher.access === "PENDING";
  const subs = teacher.substitutions;
  const rows = [
    ...teacher.classes.map((c) => ({ key: c.id, name: c.name, role: t(`teachers.panel.classRoles.${c.role}`), when: schedule(t, c.schedule), badge: false })),
    ...subs.map((s) => ({ key: `${s.classId}-${s.startsAt}`, name: s.name, role: t("teachers.panel.classRoles.SUBSTITUTE"), when: formatDateTime(s.startsAt), badge: true })),
  ];

  const resumo = (
    <div className="flex flex-col gap-6">
      <RecordSection title={t("teachers.panel.graduations")}>
        {teacher.modalities.length === 0 ? (
          <p>{t("teachers.panel.none")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {teacher.modalities.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3">
                <ModalityDot name={m.name} />
                {m.level !== null && m.levelColor !== null ? (
                  <GraduationBelt
                    name={m.level}
                    color={m.levelColor}
                    secondaryColor={m.levelSecondaryColor}
                    degree={m.degree ?? 0}
                    label={m.degree ? t("teachers.belt", { level: m.level, count: m.degree }) : t("teachers.beltNoDegree", { level: m.level })}
                  />
                ) : (
                  t("format.empty")
                )}
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
      <RecordSection title={t("teachers.panel.about")}>
        <p className="break-words">{teacher.bio ?? t("teachers.panel.noBio")}</p>
        <p className="mt-2 text-sm text-muted-foreground">{teacher.directoryConsent ? t("teachers.panel.listed") : t("teachers.panel.notListed")}</p>
      </RecordSection>
      <RecordSection title={t("teachers.panel.contact")}>
        <RecordFields>
          <RecordField label={t("teachers.panel.phone")}>{teacher.phone ?? t("teachers.panel.none")}</RecordField>
          <RecordField label={t("teachers.panel.email")}>{teacher.email ?? t("teachers.panel.none")}</RecordField>
        </RecordFields>
        <div className="mt-3">
          <WhatsAppButton phone={teacher.phone ?? undefined} />
        </div>
      </RecordSection>
      {teacher.management.units.length > 0 && (
        <RecordSection title={t("teachers.panel.management.title")}>
          {!hasAccess && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.needsAccess")}</p>}
          {hasAccess && !teacher.management.canChange && <p className="text-sm text-muted-foreground">{t("teachers.panel.management.readOnly")}</p>}
          <ul className="flex flex-col gap-3">
            {teacher.management.units.map((u) => (
              <li key={u.unitId} className="flex flex-wrap items-center justify-between gap-3">
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="break-words">{u.name}</span>
                  {u.invitePending && <StatusBadge status="PENDING" label={t("teachers.panel.management.invitePending")} />}
                </span>
                <Switch
                  checked={u.enabled}
                  label={t("teachers.panel.management.unitLabel", { unit: u.name })}
                  disabled={!teacher.management.canChange || (!u.enabled && (!hasAccess || teacher.status !== "ACTIVE"))}
                  onCheckedChange={() => setSwitching({ unitId: u.unitId, name: u.name, enabled: u.enabled })}
                />
              </li>
            ))}
          </ul>
        </RecordSection>
      )}
    </div>
  );
  const turmas = (
    <div className="flex flex-col gap-6">
      <RecordSection title={t("teachers.panel.classes")}>
        {rows.length === 0 ? (
          <p>{t("teachers.panel.noClasses")}</p>
        ) : (
          <table className="w-full overflow-hidden rounded-md border border-divider text-left text-sm">
            <thead className="bg-surface-soft">
              <tr className="text-xs text-muted-foreground">
                <th scope="col" className="px-3 py-2 font-semibold">{t("teachers.panel.classColumn")}</th>
                <th scope="col" className="px-3 py-2 font-semibold">{t("teachers.panel.roleColumn")}</th>
                <th scope="col" className="px-3 py-2 font-semibold">{t("teachers.panel.scheduleColumn")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} className="border-t border-divider align-top">
                  <td className="break-words px-3 py-2">{r.name}</td>
                  <td className="px-3 py-2">{r.role}</td>
                  <td className="px-3 py-2">
                    {r.badge && <StatusBadge status="SCHEDULED" label={t("teachers.panel.substitution")} className="mr-2" />}
                    {r.when}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </RecordSection>
      <RecordSection title={t("teachers.panel.upcoming")}>
        {teacher.upcomingClasses.length === 0 ? (
          <p>{t("teachers.panel.noUpcoming")}</p>
        ) : (
          <ul>
            {teacher.upcomingClasses.map((c) => (
              <li key={`${c.classId ?? c.name}-${c.startsAt}`}>
                {formatDateTime(c.startsAt)} · {c.name}
                {subs.some((s) => s.classId === c.classId && s.startsAt === c.startsAt) && ` · ${t("teachers.panel.substitutionLower")}`}
              </li>
            ))}
          </ul>
        )}
      </RecordSection>
    </div>
  );

  return (
    <RecordPage
      avatar={<PersonAvatar name={teacher.name} photoUrl={teacher.photoUrl} size="lg" />}
      title={teacher.name}
      subtitle={subtitle}
      badges={
        <>
          <StatusBadge status={teacher.status} label={t(`teachers.statuses.${teacher.status}`)} />
          {teacher.directoryConsent && <StatusBadge status="SCHEDULED" label={t("teachers.panel.inDirectory")} />}
        </>
      }
      primaryAction={
        canWrite && (
          <Button variant="secondary" className="min-h-11" onClick={() => void navigate(hrefOf("teacherEdit", { id: teacher.id }) + listSearch(search))}>
            {t("teachers.panel.edit")}
          </Button>
        )
      }
      actions={actions}
      tabsLabel={t("teachers.record.tabsLabel")}
      tab={aba}
      onTabChange={setAba}
      lastChange={teacher.lastChange ?? null}
      tabs={[
        { id: "resumo", label: t("teachers.record.tabs.resumo"), content: resumo },
        { id: "turmas", label: t("teachers.record.tabs.turmas"), content: turmas },
      ]}
    >
      <DeactivateTeacherDialog
        teacher={deactivating ? teacher : null}
        onClose={() => setDeactivating(false)}
        onDone={() => {
          toast.success(t("teachers.panel.deactivateDialog.done"));
          void onRefresh();
        }}
      />
      <RemoveTeacherAccessDialog
        teacher={removing ? teacher : null}
        onClose={() => setRemoving(false)}
        onDone={() => {
          toast.success(t("teachers.panel.removeAccess.done"));
          void onRefresh();
        }}
      />
      <ManagementSwitchDialog
        teacher={teacher}
        target={switching}
        onClose={() => setSwitching(null)}
        onDone={() => {
          toast.success(t("teachers.panel.management.done"));
          void onRefresh();
        }}
      />
      <GrantAccessDialog
        teacher={granting ? teacher : null}
        onClose={() => setGranting(false)}
        onDone={() => {
          toast.success(t("teachers.panel.grant.done"));
          void onRefresh();
        }}
      />
    </RecordPage>
  );
}

function Content() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useTeacher(id);
  const list = useListTo("/professores");
  // RNF-59: ficha em tela; "Professores" na trilha volta à lista com a consulta; o nome entra depois do GET.
  useScreenTrail({ list, parts: [{ label: api.teacher?.name ?? t("teachers.panel.eyebrow") }] });
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (api.status === "notFound") return <EmptyState title={t("teachers.panel.notFoundTitle")} text={t("teachers.panel.notFoundText")} />;
  if (!api.teacher) return <ErrorState onRetry={api.retry} />;
  return <Panel teacher={api.teacher} onRefresh={api.refresh} />;
}

// RF-PRO-02 e RNF-59: ficha em tela irmã da lista, com abas em `?aba=`, dar acesso e reenviar convite; a barreira de dados é o servidor.
export const TeacherPanel = Content;
