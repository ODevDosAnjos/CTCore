import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { hrefOf } from "@/routes";
import type { TFunction } from "i18next";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { useBelowSm } from "@/components/query/useBelowSm";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import { useTabParam } from "@/components/ui/useTabParam";
import { useToast } from "@/components/ui/toast";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { PersonRow } from "@/components/ui/person-row";
import { usePermissions } from "@/features/permissions/usePermissions";
import { formatDate, relativeDay } from "@/lib/format";
import { hourText, scheduleText } from "./classText";
import { DeactivateClassDialog } from "./DeactivateClassDialog";
import { useClass, type ClassDetail } from "./useClasses";

// Bloco plano do canvas: título em negrito e conteúdo, sem cartão.
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </section>
  );
}

// D7: só http e https viram botão; qualquer outro esquema (javascript:, data:) é ignorado.
function safeLink(link: string | null) {
  if (!link) return null;
  try {
    const u = new URL(link);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

// "chat.whatsapp.com/…Lp2A": o endereço sem o miolo.
function shortLink(href: string) {
  const u = new URL(href);
  const path = u.pathname.replace(/^\/|\/$/g, "");
  return path ? `${u.host}/…${path.slice(-4)}` : u.host;
}

// "Hoje, 19h30 · Rafael Duarte", "Amanhã, …" ou "dd/mm, …".
function nextClassText(t: TFunction, next: NonNullable<ClassDetail["nextClass"]>) {
  const days = relativeDay(next.date);
  const day = days === 0 ? t("classes.panel.today") : days === -1 ? t("classes.panel.tomorrow") : formatDate(next.date).slice(0, 5);
  return t("classes.panel.nextLine", { day, time: hourText(next.startsAt), teacher: next.teacher.name });
}

// Alunos mostrados no painel; o restante vai por "Ver todos os alunos" (D5).
const SHOWN = 10;

function Panel({ klass, onRefresh }: { klass: ClassDetail; onRefresh: () => Promise<void> }) {
  const { t } = useTranslation();
  const narrow = useBelowSm();
  const [deactivating, setDeactivating] = useState(false);
  const navigate = useNavigate();
  const { search } = useLocation();
  const [aba, setAba] = useTabParam(["resumo", "alunos"]);
  const toast = useToast();
  const { permissions } = usePermissions();
  const canManage = !!permissions && permissions.CLASSES_MANAGE !== "NONE";
  const group = safeLink(klass.groupLink);
  const inactive = klass.status !== "ACTIVE";
  const canNotify = !!permissions && permissions.ANNOUNCEMENTS !== "NONE" && !inactive;

  const edit = (
    <Button key="edit" variant="secondary" className={narrow ? "w-full min-h-11" : "min-h-11"} disabled={!canManage || inactive} onClick={() => void navigate(hrefOf("classEdit", { id: klass.id }) + listSearch(search))} aria-label={narrow ? t("classes.panel.editNarrowLabel") : undefined}>
      {t(narrow ? "classes.panel.editNarrow" : "classes.panel.edit")}
    </Button>
  );
  const notify = canNotify ? (
    <Button key="notify" variant="whatsapp" className={narrow ? "w-full min-h-11" : "min-h-11"} asChild>
      <Link to={`/operacao/comunicados/novo?classId=${klass.id}`}>{t("classes.panel.notify")}</Link>
    </Button>
  ) : (
    <Button key="notify" variant="whatsapp" className={narrow ? "w-full min-h-11" : "min-h-11"} disabled>
      {t("classes.panel.notify")}
    </Button>
  );
  const open = group ? (
    <Button key="group" variant="secondary" className={narrow ? "w-full min-h-11" : "min-h-11"} asChild>
      <a href={group} target="_blank" rel="noopener noreferrer">
        {t("classes.panel.openGroup")}
      </a>
    </Button>
  ) : (
    <Button key="group" variant="secondary" className={narrow ? "w-full min-h-11" : "min-h-11"} disabled>
      {t("classes.panel.openGroup")}
    </Button>
  );
  const deactivate = (
    <Button key="deactivate" variant="danger" className={narrow ? "w-full min-h-11" : "ml-auto min-h-11"} disabled={!canManage || inactive} onClick={() => setDeactivating(true)} aria-label={narrow ? t("classes.panel.deactivateNarrowLabel") : undefined}>
      {t(narrow ? "classes.panel.deactivateNarrow" : "classes.panel.deactivate")}
    </Button>
  );
  // Celular: botões em coluna, "Editar turma" por último e "Desativar turma" logo acima.
  const actions = narrow ? (
    <div className="flex w-full flex-col gap-2">{[notify, open, deactivate, edit]}</div>
  ) : (
    <div className="flex w-full flex-wrap items-center gap-2">{[edit, notify, open, deactivate]}</div>
  );

  const primary = klass.students.filter((s) => s.primary).length;
  const subtitle = [klass.unit.name, klass.ageRange?.name, scheduleText(t, klass.schedule)].filter(Boolean).join(" · ");

  const resumo = (
    <div className="flex flex-col gap-6">
      <Section title={t("classes.panel.nextClass")}>
        <p>{klass.nextClass ? nextClassText(t, klass.nextClass) : t("classes.panel.noNext")}</p>
      </Section>
      <Section title={t("classes.panel.team")}>
        <p className="break-words">
          {[t("classes.panel.headLine", { name: klass.head.name }), ...klass.assistants.map((a) => t("classes.panel.assistantLine", { name: a.name }))].join(" · ")}
        </p>
      </Section>
      <Section title={t("classes.panel.capacity")}>
        <p>{klass.capacity === null ? t("classes.panel.noCapacity") : t("classes.panel.capacityLine", { count: klass.capacity })}</p>
      </Section>
      <Section title={t("classes.panel.group")}>
        <p className="break-words">{group ? shortLink(group) : t("classes.panel.noGroup")}</p>
      </Section>
    </div>
  );
  const alunos = (
    <div className="flex flex-col gap-6">
      <Section title={t("classes.panel.activeStudents")}>
        {klass.students.length === 0 ? (
          <p>{t("classes.panel.noStudents")}</p>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{t("classes.panel.studentsSummary", { primary, other: klass.students.length - primary })}</p>
            <ul className="flex flex-col gap-3">
              {klass.students.slice(0, SHOWN).map((s) => (
                <li key={s.id}>
                  <PersonRow
                    name={s.name}
                    size="sm"
                    secondary={t(s.primary ? "classes.panel.primary" : "classes.panel.otherSlot")}
                    action={
                      s.belt && s.beltColor ? (
                        <GraduationBelt
                          name={s.belt}
                          color={s.beltColor}
                          secondaryColor={s.beltSecondaryColor}
                          degree={s.degree}
                          label={s.degree ? t("classes.panel.belt", { level: s.belt, count: s.degree }) : t("classes.panel.beltNoDegree", { level: s.belt })}
                        />
                      ) : undefined
                    }
                  />
                </li>
              ))}
            </ul>
          </>
        )}
        <Link to={`/alunos?classId=${klass.id}`} className="inline-flex min-h-11 items-center text-sm underline">
          {t("classes.panel.viewAllStudents")}
        </Link>
      </Section>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <PageHeader title={klass.name} subtitle={subtitle} />
        <div className="flex flex-wrap gap-2">
          <Badge tone="neutral">{klass.modality.name}</Badge>
          {klass.overCapacity && klass.capacity !== null && <Badge tone="warn">{t("classes.over", { count: klass.activeStudents, capacity: klass.capacity })}</Badge>}
          {inactive && <StatusBadge status={klass.status} label={t(`classes.statuses.${klass.status}`)} />}
        </div>
      </div>
      {actions}
      <Tabs
        label={t("classes.record.tabsLabel")}
        value={aba}
        onValueChange={setAba}
        tabs={[
          { id: "resumo", label: t("classes.record.tabs.resumo"), content: resumo },
          { id: "alunos", label: t("classes.record.tabs.alunos"), content: alunos },
        ]}
      />
      <DeactivateClassDialog
        klass={deactivating ? klass : null}
        onClose={() => setDeactivating(false)}
        onDone={() => {
          toast.success(t("classes.panel.deactivateDialog.done"));
          void onRefresh();
        }}
      />
    </div>
  );
}

function Content() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useClass(id);
  const list = useListTo("/turmas");
  // RNF-59: ficha em tela; "Turmas" na trilha volta à lista com a consulta; o nome entra depois do GET.
  useScreenTrail({ list, parts: [{ label: api.klass?.name ?? t("classes.panel.eyebrow") }] });
  if (api.status === "loading") return <LoadingState />;
  if (api.status === "forbidden") return <ForbiddenState />;
  if (api.status === "notFound") return <EmptyState title={t("classes.panel.notFoundTitle")} text={t("classes.panel.notFoundText")} />;
  if (!api.klass) return <ErrorState onRetry={api.retry} />;
  return <Panel klass={api.klass} onRefresh={api.refresh} />;
}

// RF-TUR-02 e RNF-59: ficha da turma em tela irmã da lista, com abas em `?aba=`; a barreira de dados é o servidor.
export const ClassPanel = Content;
