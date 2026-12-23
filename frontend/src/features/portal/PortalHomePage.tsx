import { IdCard } from "lucide-react";
import { useId, useState } from "react";
import { Link, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import { Card } from "@/components/Card";
import { ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { PillFilter } from "@/components/ui/pill-filter";
import { useSession } from "@/features/auth/SessionProvider";
import { DEFAULT_TZ, formatCurrency } from "@/lib/format";
import { PortalBelts } from "./PortalBelts";
import { PortalChargeCard } from "./PortalChargeCard";
import { PortalNextLesson, PortalNextLessons } from "./PortalNextLessons";
import { PortalNoticesCard } from "./PortalNoticesCard";
import { usePortalHome, type HomeStudent, type PortalHomeData } from "./usePortalHome";

const ALL = "all";
const today = () => new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: DEFAULT_TZ });
const key = (modality: string, unit: string) => `${modality}|${unit}`;

// RF-POR-02: Início do aluno e do responsável. O portal reduzido não tem Início e vai ao Financeiro (RN-POR-08).
export function PortalHomePage() {
  const { t } = useTranslation();
  const { state } = useSession();
  const firstName = (state.status === "ready" ? state.session.account.name : null)?.trim().split(" ")[0];
  const home = usePortalHome(null);

  if (home.data?.reduced) return <Navigate to="/portal/financeiro" replace />;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={firstName ? t("portalHome.greeting", { name: firstName }) : t("portalHome.greetingNoName")} subtitle={today()} />
      <Loaded {...home}>
        {(data) =>
          data.students.length > 1 ? (
            <Family data={data} reload={home.reload} />
          ) : (
            <StudentBlock data={data} reload={home.reload} />
          )
        }
      </Loaded>
    </div>
  );
}

// Os quatro estados de uma leitura do Início: a da tela e a de cada filho, para o erro de um bloco não derrubar os outros.
function Loaded({ status, data, reload, children }: ReturnType<typeof usePortalHome> & { children: (data: PortalHomeData) => React.ReactNode }) {
  const { t } = useTranslation();
  if (status === "loading" || status === "idle") return <LoadingState variant="card" text={t("portalHome.states.loading")} />;
  if (status === "forbidden") return <ForbiddenState variant="card" />;
  if (status === "ready" && data) return children(data);
  return <ErrorState variant="card" title={t("portalHome.states.errorTitle")} onRetry={reload} />;
}

// RN-POR-05: um bloco por aluno da conta (D6), com o total da família no topo quando dois ou mais devem (D7).
function Family({ data, reload }: { data: PortalHomeData; reload: () => void }) {
  const { t } = useTranslation();
  return (
    <>
      {data.students.filter((s) => s.openCents > 0).length > 1 && (
        <Card heading="h2" title={t("portalHome.family.totalTitle")}>
          <p className="font-heading text-3xl font-semibold">{formatCurrency(data.familyOpenCents)}</p>
          <Link to="/portal/financeiro?visao=familia" className="inline-flex min-h-11 items-center underline">
            {t("portalHome.family.seeFinance")}
          </Link>
        </Card>
      )}
      {data.students.map((s) => (
        <FamilyBlock key={s.id} student={s}>
          {(headingId) =>
            s.id === data.selectedStudentId ? (
              <StudentBlock data={data} reload={reload} labelledBy={headingId} />
            ) : (
              <OtherStudent id={s.id} labelledBy={headingId} />
            )
          }
        </FamilyBlock>
      ))}
    </>
  );
}

function FamilyBlock({ student, children }: { student: HomeStudent; children: (headingId: string) => React.ReactNode }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="break-words text-2xl font-semibold uppercase">
        {student.self ? t("portalHome.family.you") : student.name}
      </h2>
      {children(id)}
    </section>
  );
}

function OtherStudent({ id, labelledBy }: { id: string; labelledBy: string }) {
  const home = usePortalHome(id);
  return <Loaded {...home}>{(data) => <StudentBlock data={data} reload={home.reload} labelledBy={labelledBy} />}</Loaded>;
}

// Primeiro o que pede ação (próxima aula e pagamento); cartão sem conteúdo não aparece (D5). `labelledBy`: o bloco é de um filho.
function StudentBlock({ data, reload, labelledBy }: { data: PortalHomeData; reload: () => void; labelledBy?: string }) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState(ALL);
  const level = labelledBy ? "h3" : "h2";
  const card = { heading: level, labelledBy } as const;

  // RN-POR-04: etiqueta e filtro só com mais de uma combinação de modalidade e unidade (a faixa filtra pela modalidade).
  const option = (modality: string, unit: string) => t("portalHome.filter.option", { modality, unit });
  const combos = new Map<string, string>();
  for (const c of data.charges.items) if (c.modality) combos.set(key(c.modality.id, c.unit.id), option(c.modality.name, c.unit.name));
  for (const l of data.lessons) combos.set(key(l.modality.id, l.unit.id), option(l.modality.name, l.unit.name));
  const many = combos.size > 1;
  const active = many && combos.has(filter) ? filter : ALL;
  const fits = (modality: string | undefined, unit: string) => active === ALL || modality === undefined || key(modality, unit) === active;

  const charges = data.charges.items.filter((c) => fits(c.modality?.id, c.unit.id));
  const lessons = data.lessons.filter((l) => fits(l.modality.id, l.unit.id));
  const next = lessons.find((l) => l.status !== "CANCELLED");
  const rest = lessons.filter((l) => l !== next);
  const belts = data.belts.filter((b) => active === ALL || b.modality.id === active.split("|")[0]);

  return (
    <div className="flex flex-col gap-4">
      {many && (
        <PillFilter
          label={t("portalHome.filter.label")}
          allLabel={t("portalHome.filter.all")}
          value={active === ALL ? "" : active}
          onChange={(id) => setFilter(id || ALL)}
          options={[...combos].map(([id, name]) => ({ id, name }))}
        />
      )}
      {next && <PortalNextLesson lesson={next} agenda={rest.length === 0} {...card} />}
      {data.charges.payer &&
        (charges.length > 0 ? (
          <PortalChargeCard items={charges} onChanged={reload} {...card} />
        ) : (
          <Link to="/portal/financeiro" className="inline-flex min-h-11 items-center self-start underline">
            {t("portalHome.charges.upToDateLine")}
          </Link>
        ))}
      {rest.length > 0 && <PortalNextLessons items={rest} {...card} />}
      {lessons.length === 0 && <p className="text-muted-foreground">{t("portalHome.lessons.empty")}</p>}
      {(data.announcements.items.length > 0 || belts.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:[&>:only-child]:col-span-2">
          <PortalNoticesCard data={data.announcements} {...card} />
          <PortalBelts items={belts} {...card} />
        </div>
      )}
      <Link to={`/portal/carteirinha${data.selectedStudentId ? `?aluno=${data.selectedStudentId}` : ""}`} className="inline-flex min-h-11 items-center gap-2 self-start text-sm underline">
        <IdCard aria-hidden="true" className="size-4" />
        {t("portalCard.link")}
      </Link>
    </div>
  );
}
