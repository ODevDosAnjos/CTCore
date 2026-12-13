import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { useToast } from "@/components/ui/toast";
import { Drawer, type DrawerAction } from "@/components/ui/drawer";
import type { RowAction } from "@/components/query/RowMenu";
import { AnnounceLessonDialog, type LessonNotice } from "@/features/announcements/AnnounceLessonDialog";
import { ModalityDot } from "@/components/ui/modality-dot";
import { PersonAvatar } from "@/components/ui/person-row";
import { useSession } from "@/features/auth/SessionProvider";
import { usePermissions } from "@/features/permissions/usePermissions";
import { StudentSimpleList } from "@/features/students/StudentSimpleList";
import { br, hourLabel, weekday } from "./agendaDates";
import { CancelLessonDialog } from "./CancelLessonDialog";
import { CorrectTeacherDialog } from "./CorrectTeacherDialog";
import { EditLessonDialog, type EditSaved } from "./EditLessonDialog";
import { cancelReasonText, lessonName } from "./LessonCard";
import { useLesson, type LessonDetail } from "./useLesson";
import { teachAnyway } from "./useLessonActions";
import { ApiError } from "@/lib/api";

// Só http e https viram link (como o painel da turma).
function safeLink(link: string | null) {
  if (!link) return null;
  try {
    const u = new URL(link);
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

// Link do grupo sem o protocolo: "chat.whatsapp.com/…F7kQ".
const shortLink = (href: string) => {
  const bare = href.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return bare.length > 28 ? `${bare.slice(0, bare.indexOf("/") + 1)}…${bare.slice(-4)}` : bare;
};

function BackLink() {
  const { t } = useTranslation();
  const { search } = useLocation();
  return (
    <Link to={{ pathname: "/agenda", search }} className="inline-flex min-h-11 items-center self-start text-sm underline">
      {t("agenda.panel.back")}
    </Link>
  );
}

// Bloco plano do canvas: título pequeno e conteúdo.
function Block({ label, children }: { label: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-semibold text-muted-foreground">{label}</h3>
      <div className="break-words">{children}</div>
    </section>
  );
}

// Gaveta da aula sobre a agenda: fechar volta a /agenda na mesma semana (D3). `hidden`: a janela (editar, corrigir, cancelar, avisar) abre sozinha, sem gaveta por baixo (RNF-59, issue 801).
function DrawerShell({ hidden, title, subtitle, action, moreActions, children }: { hidden?: boolean; title?: string; subtitle?: ReactNode; action?: DrawerAction; moreActions?: RowAction[]; children: ReactNode }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  if (hidden) return null;
  return (
    <Drawer scrim="canvas" open onOpenChange={(open) => !open && void navigate({ pathname: "/agenda", search })} title={title ?? t("agenda.panel.eyebrow")} subtitle={subtitle} action={action} moreActions={moreActions}>
      {children}
    </Drawer>
  );
}

// A aula avulsa (sem turma) avisa a turma de visibilidade ou, sem ela, a unidade, com o tipo "Aula avulsa" (RN-COM-04, issue 655).
const targetOf = (lesson: LessonDetail): LessonNotice["target"] => {
  const klass = lesson.class ?? lesson.visibilityClass;
  return klass ? { kind: "CLASS", classId: klass.id, name: klass.name, hasGroup: !!lesson.groupLink } : { kind: "UNIT", unitId: lesson.unit.id, name: lesson.unit.name };
};
const noticeOf = (lesson: LessonDetail, over: Partial<LessonNotice> = {}): LessonNotice => ({
  target: targetOf(lesson),
  date: lesson.date,
  time: lesson.startsAt,
  cancelled: lesson.status === "CANCELLED",
  type: lesson.status === "CANCELLED" ? "CANCELED_CLASS" : lesson.class ? "GENERAL" : "EXTRA_CLASS",
  ...over,
});

function Panel({ lesson, noticeOpen, onChanged, onNotice }: { lesson: LessonDetail; noticeOpen: boolean; onChanged: () => void; onNotice: (n: LessonNotice) => void }) {
  const { t } = useTranslation();
  const toast = useToast();
  const saved = (key: string) => () => {
    toast.success(t(key));
    onChanged();
  };
  const { search } = useLocation();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"edit" | "correct" | "cancel">();
  const [teaching, setTeaching] = useState(false);
  // RN-AGE-09: a aula cancelada pelo feriado volta a Agendada; o servidor tira a turma do aviso ainda não enviado.
  async function teach() {
    setTeaching(true);
    try {
      await teachAnyway(lesson.id);
      saved("agenda.panel.teachAnywayDone")();
    } catch (e) {
      toast.error(t(`agenda.panel.teachAnywayErrors.${e instanceof ApiError && [403, 409].includes(e.status) ? e.status : "generic"}`));
    } finally {
      setTeaching(false);
    }
  }
  const group = safeLink(lesson.groupLink);
  const cancelled = lesson.status === "CANCELLED";
  const completed = lesson.status === "COMPLETED";
  const { permissions } = usePermissions();
  const { state } = useSession();
  const role = state.status === "ready" ? state.session.links.find((l) => l.id === state.session.activeLinkId)?.role : undefined;
  const teacherRecord = role === "TEACHER" && !!permissions ? permissions.STUDENT_RECORD !== "NONE" : undefined;
  const canNotify = !!permissions && permissions.ANNOUNCEMENTS !== "NONE";
  const day = t(`agenda.weekdaysLong.${weekday(lesson.date)}`).split("-")[0];
  const reason = cancelled ? cancelReasonText(lesson, t) : null;
  // R7 (issue 895): uma ação visível (a primeira liberada que não destrói) e as outras no "⋯", com Cancelar aula por último. O que o perfil ou o servidor não libera não aparece (RNF-57).
  const list: (DrawerAction & { key: string; danger?: boolean })[] = [];
  const add = (on: boolean | undefined, key: string, label: string, onClick: () => void, extra: Partial<DrawerAction> & { danger?: boolean } = {}) => on && list.push({ key, label, onClick, ...extra });
  add(canNotify, "notify", t("agenda.panel.notify"), () => onNotice(noticeOf(lesson)));
  add(lesson.canEdit, "edit", t(completed ? "agenda.panel.correct" : "agenda.panel.editLabel"), () => setDialog(completed ? "correct" : "edit"), completed ? {} : { ariaLabel: t("agenda.panel.editLabel") });
  add(lesson.canViewClass && !!lesson.class, "viewClass", t("agenda.panel.viewClass"), () => void navigate(`/turmas/${lesson.class!.id}`));
  add(lesson.canTeachAnyway, "teach", t("agenda.panel.teachAnyway"), () => void teach(), { loading: teaching });
  add(lesson.canCancel, "cancel", t("agenda.panel.cancelLabel"), () => setDialog("cancel"), { danger: true });
  const first = list.find((a) => !a.danger);
  const action = first && { label: first.key === "edit" && !completed ? t("agenda.panel.edit") : first.label, onClick: first.onClick, loading: first.loading, ariaLabel: first.ariaLabel };
  const moreActions: RowAction[] = list.filter((a) => a !== first).map((a) => ({ key: a.key, label: a.label, onSelect: a.onClick, danger: a.danger }));
  return (
    <>
      <DrawerShell
        hidden={!!dialog || noticeOpen}
        title={lessonName(lesson)}
        action={action}
        moreActions={moreActions}
        subtitle={
          <>
            <div className="flex flex-wrap gap-2">
              <ModalityDot name={lesson.modality.name} />
              {!lesson.class && <Badge tone="neutral">{t("agenda.adhoc")}</Badge>}
              {lesson.substitute && <Badge tone="info">{t("agenda.substitute")}</Badge>}
              <StatusBadge status={lesson.status} label={t(`agenda.panel.statuses.${lesson.status}`)} />
            </div>
            <p className="break-words text-sm text-muted-foreground">
              {t("agenda.panel.whenLine", { day, date: br(lesson.date), from: hourLabel(lesson.startsAt), to: hourLabel(lesson.endsAt), unit: lesson.unit.name })}
            </p>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          {reason && (
            <Banner tone="ok">
              <span className="font-medium">{t("agenda.panel.reason")}</span> {reason}
            </Banner>
          )}
          <Block label={t("agenda.panel.teacher")}>
            <span className="flex flex-wrap items-center gap-2">
              <PersonAvatar name={lesson.teacher.name} size="sm" />
              {lesson.teacher.name}
              {lesson.substitute && <Badge tone="info">{t("agenda.substitute")}</Badge>}
            </span>
          </Block>
          {lesson.substitute && lesson.head && <Block label={t("agenda.panel.head")}>{lesson.head.name}</Block>}
          {!lesson.class && <Block label={t("agenda.panel.visibility")}>{lesson.visibilityClass?.name ?? t("agenda.panel.visibilityAll")}</Block>}
          {!lesson.class && <Block label={t("agenda.panel.createdBy")}>{lesson.createdBy?.name ?? t("format.system")}</Block>}
          {lesson.class && (
            <>
              <Block label={t("agenda.panel.students")}>{t("agenda.panel.activeCount", { count: lesson.activeStudents })}</Block>
              <Block label={t("agenda.panel.trials")}>{lesson.trialClasses > 0 ? t("agenda.panel.trialsCount", { count: lesson.trialClasses }) : t("agenda.panel.trialsNone")}</Block>
              <Block label={t("agenda.panel.group")}>
                {group ? (
                  <a href={group} target="_blank" rel="noopener noreferrer" className="underline">
                    {shortLink(group)}
                  </a>
                ) : (
                  t("agenda.panel.noGroup")
                )}
              </Block>
            </>
          )}
          {cancelled && (
            <Block label={t("agenda.panel.noticeTitle")}>
              {t("agenda.panel.noticeText", { name: lessonName(lesson), date: br(lesson.date), from: lesson.startsAt, to: lesson.endsAt, reason: reason ?? "" })}
            </Block>
          )}
          {lesson.class && (
            <section className="flex flex-col gap-2">
              <h3 className="text-base font-semibold">{t("students.simple.title")}</h3>
              <StudentSimpleList
                lessonId={lesson.id}
                recordHref={teacherRecord ? (sid) => ({ pathname: `/agenda/aulas/${lesson.id}/alunos/${sid}`, search }) : undefined}
                noRecordNotice={teacherRecord === false}
              />
            </section>
          )}
        </div>
      </DrawerShell>
      <EditLessonDialog lesson={dialog === "edit" ? lesson : null} onClose={() => setDialog(undefined)} onSaved={(info: EditSaved) => {
          saved("agenda.edit.saved")();
          // R10: "Avisar a turma" abre o comunicado pronto depois de salvar.
          if (info.notify && lesson.class) onNotice(noticeOf(lesson, { cancelled: false, date: info.date, time: info.startsAt, type: info.teacherChanged ? "TEACHER_CHANGE" : info.timeChanged ? "SCHEDULE_CHANGE" : "GENERAL" }));
        }}
      />
      <CorrectTeacherDialog lesson={dialog === "correct" ? lesson : null} onClose={() => setDialog(undefined)} onSaved={saved("agenda.correct.saved")} />
      <CancelLessonDialog lesson={dialog === "cancel" ? lesson : null} onClose={() => setDialog(undefined)} onSaved={saved("agenda.cancel.saved")} />
    </>
  );
}

function Body({ noticeOpen, onNotice }: { noticeOpen: boolean; onNotice: (n: LessonNotice) => void }) {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const api = useLesson(id);
  // Ao recarregar depois de salvar, a gaveta fica com a aula anterior: se ela sumisse, uma janela aberta por cima (Avisar turma) perderia o foco.
  const [kept, setKept] = useState<LessonDetail>();
  if (api.lesson && api.lesson !== kept) setKept(api.lesson);
  const shown = api.lesson ?? (api.status === "loading" && kept?.id === id ? kept : undefined);
  if (api.status === "loading" && !shown) {
    return (
      <DrawerShell>
        <LoadingState />
      </DrawerShell>
    );
  }
  if (api.status === "forbidden") {
    return (
      <DrawerShell>
        <ForbiddenState />
      </DrawerShell>
    );
  }
  if (api.status === "notFound") {
    return (
      <DrawerShell>
        <EmptyState title={t("agenda.panel.notFoundTitle")} text={t("agenda.panel.notFoundText")} action={<BackLink />} />
      </DrawerShell>
    );
  }
  if (!shown) {
    return (
      <DrawerShell>
        <ErrorState onRetry={api.retry} />
      </DrawerShell>
    );
  }
  return <Panel lesson={shown} noticeOpen={noticeOpen} onChanged={api.retry} onNotice={onNotice} />;
}

// O aviso fica fora do painel: recarregar a aula desmonta o painel, e a janela precisa continuar aberta.
function Content() {
  const [notice, setNotice] = useState<LessonNotice | null>(null);
  return (
    <>
      <Body noticeOpen={!!notice} onNotice={setNotice} />
      <AnnounceLessonDialog notice={notice} onClose={() => setNotice(null)} />
    </>
  );
}

// RF-AGE-02: painel da aula em gaveta sobre a agenda (a página-base vem da rota-pai); a barreira de dados é o servidor.
export function LessonPanelPage() {
  return <Content />;
}
