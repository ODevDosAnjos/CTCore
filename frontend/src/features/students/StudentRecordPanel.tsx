import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams, type To, useSearchParams } from "react-router";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { RecordEditButton } from "@/components/record/RecordEditButton";
import { RecordPage } from "@/components/record/RecordPage";
import type { RowAction } from "@/components/query/RowMenu";
import { useToast } from "@/components/ui/toast";
import { useTabParam } from "@/components/ui/useTabParam";
import { EmailList } from "@/features/emails/EmailList";
import { downloadJson } from "@/lib/downloadJson";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { Banner } from "@/components/ui/banner";
import { StatusBadge } from "@/components/ui/badge";
import { PersonAvatar } from "@/components/ui/person-row";
import { OneOffChargeDialog } from "@/features/charges/OneOffChargeDialog";
import { usePermissions } from "@/features/permissions/usePermissions";
import { FINANCIAL_PREFIX, StudentFinancialTab, isOverdue } from "./StudentFinancialTab";
import { hrefOf } from "@/routes";
import { AnonymizeStudentDialog } from "./AnonymizeStudentDialog";
import { RecordEnrollment, canAddModality } from "./RecordEnrollment";
import { RecordGraduations } from "./RecordGraduations";
import { RecordGuardians } from "./RecordGuardians";
import { RecordHistory } from "./RecordHistory";
import { RecordSummary } from "./RecordSummary";
import { isOpen, ModalitySituation } from "./modalitySituation";
import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from "@/components/query/Pagination";
import { useStudentCharges, useStudentOverdue } from "@/features/charges/useChargeActions";
import { useEnrollment, useStudentBenefits, useStudentRecord } from "./useStudentRecord";

const TABS = ["summary", "enrollment", "financial", "graduations", "guardians", "history", "emails"] as const;
type Tab = (typeof TABS)[number];
// O Professor vê só o Resumo e os Responsáveis (RF-ALU-03, R26): matrícula, histórico e o que vier depois são da gestão.
const TEACHER_TABS: readonly Tab[] = ["summary", "guardians"];
// Nome da aba no endereço (`?aba=`, D5).
const TAB_URL: Record<Tab, string> = { summary: "resumo", enrollment: "matricula", financial: "financeiro", graduations: "graduacoes", guardians: "responsaveis", history: "historico", emails: "envios" };

// Trilha da ficha como tela (RNF-59): "Pessoas › Alunos › Nome"; "Alunos" volta à lista com a consulta que veio no endereço.
function RecordTrail({ name }: { name?: string }) {
  const { t } = useTranslation();
  const list = useListTo("/alunos");
  useScreenTrail({ list, parts: [{ label: name ?? t("students.record.title") }] });
  return null;
}

function Body({ id, back }: { id: string; /** Visão do Professor (RNF-59, issue 801): a moldura do portal não tem trilha; o link volta à aula. */ back?: To }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { search } = useLocation();
  const { status, data, reload } = useStudentRecord(id);
  const { permissions, status: permStatus } = usePermissions();
  const [charging, setCharging] = useState(false);
  const [anonymizing, setAnonymizing] = useState(false);
  const toast = useToast();
  // Só a gestão vê a ação; a barreira é o servidor.
  const canEdit = !!permissions && permissions.STUDENT_MANAGE !== "NONE";
  const enrollment = useEnrollment(id, canEdit);
  // D6: só quem tem Cobranças lê as cobranças do aluno; o Professor nem faz o pedido.
  const canCollect = !!permissions && permissions.COLLECTIONS !== "NONE";
  // RNF-27: a página das cobranças fica no endereço, com prefixo próprio para não valer em outra aba.
  const [params] = useSearchParams();
  const chargePage = Math.max(1, Math.trunc(Number(params.get(`${FINANCIAL_PREFIX}pagina`))) || 1);
  const chargeSize = PAGE_SIZES.find((n) => n === Number(params.get(`${FINANCIAL_PREFIX}tamanho`))) ?? DEFAULT_PAGE_SIZE;
  const charges = useStudentCharges(id, canEdit && canCollect, chargePage, chargeSize);
  const lateCharges = useStudentOverdue(id, canEdit && canCollect && !!charges.data?.studentSummary?.overdue.count);
  // RF-ALU-03 (issue 901): benefícios só para a gestão com a permissão de Benefícios; sem ela não há pedido.
  const canGrant = !!permissions && permissions.BENEFITS !== "NONE";
  const benefits = useStudentBenefits(id, canEdit && canGrant);
  const shownBenefits = canEdit && canGrant ? benefits : undefined;
  const base = canEdit ? (canCollect ? TABS : TABS.filter((x) => x !== "financial")) : TEACHER_TABS;
  // Responsáveis existe no menor (issue 893, RN-RSP-01) e, para a gestão, enquanto houver um ligado: aos 18 anos só ela o desliga (RN-RSP-07, issue 1178).
  const visible = base.filter((x) => x !== "guardians" || data?.minor || (canEdit && !!data?.guardians.length));
  const [urlTab, setUrlTab] = useTabParam(visible.map((x) => TAB_URL[x]), TAB_URL.summary);
  let state: ReactNode = null;
  if (status === "loading" || permStatus === "loading") state = <LoadingState shape="record" />;
  else if (status === "forbidden") state = <ForbiddenState />;
  else if (status === "notFound") state = <EmptyState title={t("students.record.notFound")} text={t("students.record.notFoundText")} />;
  else if (status === "error" || !data) state = <ErrorState onRetry={reload} />;
  const bar = back ? (
    <Link to={back} className="inline-flex min-h-11 items-center self-start text-sm underline">
      {t("teacherRecord.backToLesson")}
    </Link>
  ) : (
    <RecordTrail name={data?.name} />
  );
  if (state || !data) return <div className="flex flex-col gap-4">{bar}{state}</div>;

  const enrollStatus = enrollment.data?.status;
  const overdue = charges.status === "ready" ? isOverdue(charges.data) : undefined;
  const since = enrollment.data?.status === "NONE" ? null : enrollment.data?.enrolledAt;
  const line = [t("students.age", { count: data.age }), since && t("students.record.since", { date: `${since.slice(5, 7)}/${since.slice(0, 4)}` }), data.registeredUnit.name].filter(Boolean).join(" · ");
  // R2, R3: uma ação visível e o resto no "⋯"; ação sem permissão ou sem vaga não entra (RNF-57).
  const actions: RowAction[] = [];
  if (canEdit && canCollect) actions.push({ key: "charge", label: t("students.record.newCharge"), onSelect: () => setCharging(true) });
  if (canEdit && enrollment.data && canAddModality(enrollment.data)) {
    actions.push({ key: "modality", label: t("students.record.enrollment.add"), onSelect: () => void navigate(`${hrefOf("enrollment")}?aluno=${id}`) });
  }
  // RF-LGP-01 (issue 117): só a gestão; o servidor confere o alcance.
  if (canEdit) {
    actions.push({
      key: "data",
      label: t("students.record.downloadData"),
      onSelect: () =>
        void downloadJson(`/students/${id}/data-export`, t("students.record.dataFileName")).then(
          () => toast.success(t("students.record.dataDownloaded")),
          () => toast.error(t("students.record.dataDownloadFailed")),
        ),
    });
  }
  // RF-LGP-04 (issue 120): só a gestão; depois de anonimizada a ficha não tem mais ação nem edição.
  if (canEdit) actions.push({ key: "anonymize", label: t("students.record.anonymize.menu"), onSelect: () => setAnonymizing(true) });
  const anonymized = !!data.anonymizedAt;
  const content: Record<Tab, ReactNode> = {
    summary: <RecordSummary record={data} modalities={enrollment.data?.modalities} charges={charges.status === "ready" ? charges.data : undefined} canCollect={canEdit && canCollect} benefits={shownBenefits} canManage={canEdit} onChanged={reload} />,
    enrollment: <RecordEnrollment studentId={id} studentName={data.name} canGrant={canGrant} enrollment={enrollment} overdue={lateCharges.data?.items} canCancel={permissions?.CHARGE_CANCEL === "FULL"} onChanged={() => { reload(); benefits.reload(); charges.reload(); }} />,
    financial: <StudentFinancialTab page={chargePage} size={chargeSize} charges={charges} benefits={shownBenefits} onChanged={() => undefined} onCharge={canEdit && canCollect ? () => setCharging(true) : undefined} />,
    graduations: <RecordGraduations studentId={id} studentName={data.name} canRegister={!!permissions && permissions.GRADUATION === "FULL"} onChanged={reload} />,
    guardians: <RecordGuardians record={data} onChanged={reload} canManage={canEdit} />,
    history: <RecordHistory id={id} />,
    emails: <EmailList path={`/students/${id}/emails`} />,
  };
  return (
    <div className="flex flex-col gap-4">
      {bar}
      <RecordPage
        avatar={<PersonAvatar name={data.name} photoUrl={data.photoUrl} size="lg" />}
        title={data.name}
        subtitle={line}
        badges={
          <>
            {anonymized && <StatusBadge status="NONE" label={t("students.record.anonymize.seal")} />}
            {enrollStatus && <StatusBadge status={enrollStatus} label={t(`students.statuses.${enrollStatus}`)} />}
            {overdue !== undefined && <StatusBadge status={overdue ? "OVERDUE" : "CURRENT"} label={t(overdue ? "students.record.financial.overdue" : "students.record.financial.current")} />}
            {enrollment.data?.modalities.filter(isOpen).map((m) => (
              <ModalitySituation key={m.id} row={m} name={m.modality.name} />
            ))}
            {(data.seals ?? []).map((seal) => (
              <StatusBadge key={seal} status={seal} label={t(`students.seals.${seal}`)} />
            ))}
          </>
        }
        primaryAction={canEdit && !anonymized && <RecordEditButton onClick={() => void navigate(hrefOf("studentEdit", { id }) + listSearch(search))} />}
        actions={anonymized ? [] : actions}
        notice={!canEdit && <Banner tone="info">{t("students.record.teacherView")}</Banner>}
        tabsLabel={t("students.record.tabsLabel")}
        tabs={visible.map((x) => ({ id: TAB_URL[x], label: t(`students.record.tabs.${x}`), content: content[x] }))}
        tab={urlTab}
        onTabChange={setUrlTab}
        lastChange={canEdit ? (data.lastChange ?? null) : undefined}
      >
        <AnonymizeStudentDialog studentId={id} open={anonymizing} onClose={() => setAnonymizing(false)} onDone={reload} />
        {charging && <OneOffChargeDialog student={{ id, name: data.name }} onClose={() => setCharging(false)} onDone={() => charges.reload()} />}
      </RecordPage>
    </div>
  );
}

// RF-ALU-03 e RNF-59: a ficha como tela própria, irmã da lista (modelo Ficha); a trilha leva de volta à lista com os filtros.
// Com `back` (Visão do Professor, aberta pela aula), o link "Voltar para a aula" no topo substitui a trilha.
export function StudentRecordPage({ studentId, back }: { studentId?: string; back?: To } = {}) {
  const params = useParams();
  const id = studentId ?? params.id ?? "";
  return <Body key={id} id={id} back={back} />;
}
