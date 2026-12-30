import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Card, Section } from "@/components/Card";
import { ActionError } from "@/components/errors/ActionError";
import { HowToFix } from "@/components/errors/HowToFix";
import { SystemScreen } from "@/components/errors/SystemScreen";
import { TraceCode } from "@/components/errors/TraceCode";
import { ApiError } from "@/lib/api";
import { DayColumn } from "@/features/agenda/WeekBoard";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Modal } from "@/components/Modal";
import { SidePanel } from "@/components/SidePanel";
import { Drawer } from "@/components/ui/drawer";
import { AddressFields, type AddressValue } from "@/components/forms/AddressFields";
import { FormBlock, FormCard, FormPage, OptionalBlock } from "@/components/forms/FormPage";
import { Breadcrumb } from "@/components/layout/Breadcrumb";
import { Popover } from "@/components/ui/popover";
import { Stepper } from "@/components/Stepper";
import { BrandMark } from "@/components/layout/BrandMark";
import { UnitMenu } from "@/components/layout/UnitMenu";
import { UserMenu } from "@/components/layout/UserMenu";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { ReadOnlyContext } from "@/features/subscription/ReadOnlyContext";
import { DataTable } from "@/components/query/DataTable";
import { RowCard } from "@/components/query/RowCard";
import { FilterChips } from "@/components/query/FilterChips";
import { FilterMenu, csv } from "@/components/query/FilterMenu";
import { ListSummary } from "@/components/query/ListSummary";
import { TotalsCards } from "@/components/query/TotalsCards";
import { ListFooter } from "@/components/query/ListFooter";
import { PeriodFilter } from "@/components/query/PeriodFilter";
import { ReportChart } from "@/components/report/ReportChart";
import { ReportExport } from "@/components/report/ReportExport";
import { RowMenu } from "@/components/query/RowMenu";
import { SelectionBar } from "@/components/query/SelectionBar";
import { BlockedState, EmptyState, ErrorState, ForbiddenState, LinkExpiredState, LoadingState } from "@/components/states";
import { GraduationBelt } from "@/components/ui/graduation-belt";
import { ModalityDot } from "@/components/ui/modality-dot";
import { Avatar, Person } from "@/components/ui/avatar";
import { PersonAvatar, PersonRow } from "@/components/ui/person-row";
import { BlockedNotice } from "@/components/ui/blocked-notice";
import { Skeleton } from "@/components/ui/skeleton";
import { FormSkeleton, ListSkeleton, RecordSkeleton } from "@/components/states/ModelSkeletons";
import { Badge, StatusBadge } from "@/components/ui/badge";
import { Banner } from "@/components/ui/banner";
import { ToastProvider, useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CodeInput } from "@/components/ui/code-input";
import { DateField } from "@/components/ui/date-field";
import { FileField } from "@/components/ui/file-field";
import { FileDrop } from "@/components/ui/file-drop";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { MoneyField, NumberField, PercentField } from "@/components/fields/fields";
import { DegreeCounter } from "@/components/ui/degree-counter";
import { PageHeader } from "@/components/ui/page-header";
import { PillFilter } from "@/components/ui/pill-filter";
import { QuickFilters } from "@/components/ui/quick-filters";
import { SearchBox } from "@/components/ui/search-box";
import { RadioCard } from "@/components/ui/radio-card";
import { Stat } from "@/components/ui/stat";
import { SummaryBox } from "@/components/ui/summary-box";
import { ChoiceCards } from "@/components/ui/choice-cards";
import { BlockerChecklist } from "@/components/ui/blocker-checklist";
import { MemoryRouter, useInRouterContext } from "react-router";
import { WindowSteps } from "@/components/ui/window-steps";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { ReasonSelect } from "@/components/ReasonSelect";
import { EMPTY_REASON } from "@/features/reasons/reasons";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { RecordPage } from "@/components/record/RecordPage";
import { RecordEditButton } from "@/components/record/RecordEditButton";
import { ListTabs } from "@/components/query/ListTabs";
import { RecordField, RecordFields, RecordSection } from "@/components/record/RecordSection";

// Vitrine só de desenvolvimento (D5): textos de exemplo fixos; a rota só existe sob import.meta.env.DEV.
const VARIANTS = ["primary", "secondary", "ghost", "ghostMuted", "danger", "dangerSolid", "accent"] as const;
const SIZES = ["sm", "md", "lg"] as const;
const STATUSES = ["ACTIVE", "DUE_SOON", "OVERDUE", "IN_REVIEW", "PENDING", "BIRTHDAY_TODAY"];
const ROWS = [
  { id: "1", nome: "Ana Souza", valor: "R$ 120,00" },
  { id: "2", nome: "Bruno Lima", valor: "R$ 95,50" },
];
const COLUMNS = [
  { key: "nome", label: "Nome", sortable: true, render: (r: (typeof ROWS)[number]) => r.nome },
  { key: "valor", label: "Valor", numeric: true, render: (r: (typeof ROWS)[number]) => r.valor },
];
const STICKY_UNITS = ["Tijuca", "Barra", "Méier", "Centro", "Norte"];
const STICKY_ROWS = [
  { id: "taxa", nome: "Taxa de matrícula", valores: ["R$ 80,00", "Não cobra", "R$ 50,00", "R$ 80,00", "Não cobra"] },
  { id: "dia", nome: "Dia de vencimento", valores: ["Dia 10", "Dia 5", "Dia 10", "Dia 15", "Dia 10"] },
];
const STICKY_COLUMNS = [
  { key: "nome", label: "Configuração", render: (r: (typeof STICKY_ROWS)[number]) => r.nome },
  ...STICKY_UNITS.map((u, i) => ({ key: u, label: u, render: (r: (typeof STICKY_ROWS)[number]) => r.valores[i] })),
];

/** Campos de valor e número em quatro estados; o de erro sai e volta ao campo uma vez para o erro aparecer (só depois de usar). */
function ValueFields({ theme }: { theme: string }) {
  const errors = useRef<HTMLDivElement>(null);
  const [degree, setDegree] = useState(2);
  useEffect(() => {
    errors.current?.querySelectorAll("input").forEach((i) => {
      i.focus();
      i.blur();
    });
  }, []);
  const noop = () => {};
  return (
    <Section heading="h2" title={`Campos de valor e número (${theme})`}>
      <div className="grid gap-3 sm:grid-cols-2">
        <MoneyField label="Valor vazio" onChange={noop} />
        <PercentField label="Percentual preenchido" initial={20} onChange={noop} />
        <NumberField label="Capacidade" min={1} max={30} suffix="alunos" initial={12} onChange={noop} />
        <DegreeCounter label="Grau" value={degree} max={4} onChange={setDegree} />
        <div ref={errors} className="grid gap-3 sm:col-span-2 sm:grid-cols-3">
          <MoneyField label="Valor com erro" max={5000} initial={9000} onChange={noop} />
          <PercentField label="Percentual com erro" onChange={noop} />
          <NumberField label="Número com erro" min={1} max={30} initial={0} onChange={noop} />
        </div>
        <MoneyField label="Valor desabilitado" initial={15000} disabled onChange={noop} />
        <PercentField label="Percentual desabilitado" initial={10} disabled onChange={noop} />
        <NumberField label="Número desabilitado" min={0} max={10} initial={3} disabled onChange={noop} />
        <DegreeCounter label="Grau desabilitado" value={1} max={4} onChange={noop} disabled />
      </div>
    </Section>
  );
}

// Peças dos relatórios (issue 163). Dia fixo, para os atalhos não mudarem com o relógio.
const REPORT_DAY = () => new Date("2026-10-26T15:00:00Z");
const REPORT_MONTHS = [
  { key: "2026-08", label: "ago/2026" },
  { key: "2026-09", label: "set/2026" },
  { key: "2026-10", label: "out/2026", inProgress: true },
];

function ReportPieces({ theme }: { theme: string }) {
  const [period, setPeriod] = useState<[string, string]>(["", ""]);
  const centro = { name: "Centro", values: [18, 24, 12] };
  return (
    <Section heading="h2" title={`Relatórios (${theme})`}>
      <div className="flex min-w-0 flex-col gap-4">
        <PeriodFilter variant="report" now={REPORT_DAY} from={period[0]} to={period[1]} onChange={(a, b) => setPeriod([a, b])} />
        <ReportChart title={`Matrículas, uma unidade (${theme})`} categories={REPORT_MONTHS} series={[centro]} format={String} />
        <ReportChart title={`Matrículas, duas unidades (${theme})`} categories={REPORT_MONTHS} series={[centro, { name: "Zona Sul", values: [9, 15, 7] }]} format={String} total />
        <div>
          <ReportExport summary="Os meses e as unidades da tela." onExport={async () => ({ fileName: "exemplo.csv", header: ["Mês"], rows: [] })} />
        </div>
      </div>
    </Section>
  );
}

function Pieces({ theme, first }: { theme: string; first: boolean }) {
  const [on, setOn] = useState(true);
  const [choice, setChoice] = useState("a");
  const [reason, setReason] = useState(EMPTY_REASON);
  const [code, setCode] = useState("48");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [pill, setPill] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [multi, setMulti] = useState("bjj");
  const [period, setPeriod] = useState<[string, string]>(["", ""]);
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [panel, setPanel] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const noop = () => {};
  return (
    <div className="flex flex-col gap-4">
      <Section heading="h2" title={`Botões (${theme})`} action={<Button variant="ghost" size="sm">Ação</Button>}>
        <div className="flex flex-wrap items-center gap-2">
          {VARIANTS.map((v) => (
            <Button key={v} variant={v}>{v}</Button>
          ))}
          {SIZES.map((s) => (
            <Button key={s} size={s} icon={<Download />}>{s}</Button>
          ))}
          <Button loading>Carregando</Button>
          <Button disabled disabledReason="Motivo de exemplo">Desabilitado</Button>
          {/* RF-ASS-05: botão de escrita com a assinatura em somente leitura */}
          <ReadOnlyContext.Provider value>
            <Button writes>Escrita em somente leitura</Button>
          </ReadOnlyContext.Provider>
        </div>
      </Section>
      <Section heading="h2" title={`Selos e avisos (${theme})`}>
        <div className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <StatusBadge key={s} status={s} label={s} />
          ))}
          <Badge tone="info">Bolsista</Badge>
        </div>
        <div className="mt-3 flex flex-col gap-2">
          {(["info", "warn", "danger", "ok"] as const).map((t) => (
            <Banner key={t} tone={t}>Aviso {t}</Banner>
          ))}
        </div>
        {first && <ToastDemo />}
      </Section>
      <Section heading="h2" title={`Números e pessoas (${theme})`}>
        <div className="flex flex-wrap items-center gap-4">
          <Stat label="Recebido" value="R$ 1.200" note="+10%" tone="ok" />
          <Avatar name="Ana Souza" />
          <Avatar name="Ana Souza" size="sm" />
          <ModalityDot name="Jiu-jitsu" />
          <GraduationBelt name="Preta" color="#111111" secondaryColor="#c00000" degree={2} label="Faixa preta · 2 graus" />
          <Person name="Bruno Lima" secondary="Faixa azul" />
          <PersonAvatar name="Diego Alves" size="lg" />
          <PersonRow name="Carla Dias" secondary="12 anos · Centro" badges={<span className="rounded-md border px-2 py-0.5 text-sm">Novo</span>} />
        </div>
        <Skeleton className="mt-3 h-4 w-48" />
        <BlockedNotice className="mt-3" title="Não dá para desmarcar" lines={["Cobrança em aberto", "Turma ativa"]} />
        <SummaryBox className="mt-3" label="Resumo" items={["Cancela a cobrança", "Avisa o aluno"]} />
        <WindowSteps className="mt-3" steps={["Dados", "Revisão", "Pronto"]} current={2} />
        <MaybeRouter>
          <BlockerChecklist className="mt-3" label="O que impede agora" items={[{ text: "2 alunos com modalidade ativa", link: { to: "/alunos", label: "Ver alunos" } }, { text: "Nenhuma turma ativa", ok: true }]} />
        </MaybeRouter>
      </Section>
      <ReportPieces theme={theme} />
      <Section heading="h2" title={`Campos (${theme})`}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome" required hint="Como no documento" error="Campo obrigatório">
            {(c) => <Input {...c} defaultValue="Ana" />}
          </Field>
          <Field label="Faixa">
            {(c) => (
              <Select {...c}>
                <option>Branca</option>
                <option>Azul</option>
              </Select>
            )}
          </Field>
          <Field label="Observação">{(c) => <Textarea {...c} maxLength={100} />}</Field>
          <Field label="Campo só de leitura">{(c) => <Input {...c} muted readOnly value="ana@exemplo.com" />}</Field>
          <Field label="Campo com ação">
            {(c) => (
              <Input
                {...c}
                type="password"
                autoComplete="off"
                defaultValue="segredo"
                action={
                  <button type="button" className="rounded-md px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    Mostrar
                  </button>
                }
              />
            )}
          </Field>
          <Field label="Texto embutido em um quadro">
            {(c) => (
              <div className="overflow-hidden rounded-card border bg-card">
                <Textarea {...c} embedded />
              </div>
            )}
          </Field>
          <div className="flex flex-col gap-2">
            <Checkbox label="Caixa" />
            <Switch label="Chave" description="Explicação da chave" checked={on} onCheckedChange={setOn} />
            <DateField aria-label="Data" defaultValue="2026-11-09" />
            <FileField aria-label="Arquivo" />
            <CodeInput aria-label="Código" value={code} onChange={setCode} />
            <RadioCard name="plano" label="Mensal" description="Renova todo mês" defaultChecked />
            <RadioCard name="plano" label="Anual" />
            <ChoiceCards legend="Motivo" required columns={2} value={choice} onChange={setChoice} options={[{ value: "a", label: "Horário" }, { value: "b", label: "Lesão" }]} />
            <SegmentedChoice label="Cobrança" value={choice === "a" ? "keep" : "cancel"} onChange={(v) => setChoice(v === "keep" ? "a" : "b")} options={[{ value: "keep", label: "Manter" }, { value: "cancel", label: "Cancelar" }]} />
            <SegmentedChoice variant="soft" label="Turmas" value={choice === "a" ? "main" : "all"} onChange={(v) => setChoice(v === "main" ? "a" : "b")} options={[{ value: "main", label: "Minhas" }, { value: "all", label: "Todas" }]} />
            <ReasonSelect context="CANCEL_CHARGE" label="Motivo do cancelamento" value={reason} onChange={setReason} note="Fica na auditoria" />
          </div>
        </div>
      </Section>
      <ValueFields theme={theme} />
      <Section heading="h2" title={`Cartões (${theme})`}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>Padrão</Card>
          <Card padding="compact">Compacto</Card>
          <Card padding="none">Sem respiro</Card>
        </div>
      </Section>
      <Section heading="h2" title={`Tabela, abas e filtros (${theme})`}>
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox className="min-w-48 flex-1" aria-label="Busca" placeholder="Nome, CPF, e-mail ou telefone" value={search} onChange={setSearch} />
          <PillFilter label="Modalidade" value={pill} onChange={setPill} allLabel="Todas" options={[{ id: "bjj", name: "Jiu-Jitsu" }, { id: "judo", name: "Judô" }]} />
          <PillFilter label="Nível" value="" onChange={noop} allLabel="Todos" options={[]} disabled />
        </div>
        <QuickFilters
          value={filter}
          onChange={setFilter}
          options={[{ key: "all", label: "Todos", count: 2 }, { key: "late", label: "Em atraso", count: 1 }]}
        />
        <DataTable columns={COLUMNS} rows={ROWS} rowKey={(r) => r.id} order="nome" onOrder={noop} selectable selected={selected} onSelectionChange={setSelected} />
        {/* RF-ORG-10 (D8): quadro transposto com a primeira coluna fixa; o cartão rola na horizontal. */}
        <div className="max-w-md rounded-card border bg-card">
          <DataTable stickyFirst columns={STICKY_COLUMNS} rows={STICKY_ROWS} rowKey={(r) => r.id} order="" onOrder={noop} />
        </div>
        <ul className="flex max-w-sm flex-col gap-3">
          <li className="rounded-md border p-3">
            <RowCard
              lead={<Avatar name="Ana Souza" decorative size="sm" />}
              title="Ana Souza"
              meta={<><ModalityDot name="Jiu-Jitsu" /><span>Centro, Norte</span><span>3 turmas</span></>}
              badge={<StatusBadge status="ACTIVE" label="Ativo" />}
              action={<Button variant="secondary">Ver</Button>}
            />
          </li>
        </ul>
        <Tabs
          label="Exemplo"
          tabs={[
            { id: "a", label: "Dados", content: <p>Primeira aba</p> },
            { id: "b", label: "Histórico", content: <p>Segunda aba</p> },
          ]}
        />
        <Stepper
          onFinish={noop}
          steps={[
            { id: "1", title: `Um ${theme}`, valid: true, content: <p>Primeira</p> },
            { id: "2", title: `Dois ${theme}`, valid: true, content: <p>Segunda</p> },
          ]}
        />
      </Section>
      <Section heading="h2" title={`Modelo de Lista (${theme})`}>
        {/* Barra numa linha só: busca à esquerda; Filtros (com o filtro rápido dentro) e a ação principal à direita; etiquetas e totais abaixo. */}
        <div className="flex flex-wrap items-center gap-2">
          <SearchBox className="w-full sm:w-80" aria-label={`Busca da lista ${theme}`} placeholder="Nome, CPF, e-mail ou telefone" value={search} onChange={setSearch} />
          <div className="flex w-full flex-wrap items-center justify-end gap-2 sm:ml-auto sm:w-auto">
            <FilterMenu
              sections={[{ key: "modalityId", label: "Modalidade", options: [{ id: "bjj", name: "Jiu-Jitsu", count: 12 }, { id: "judo", name: "Judô", count: 8 }] }]}
              quick={{
                label: "Situação do aluno",
                value: filter === "late" ? "late" : "",
                defaultId: "",
                options: [{ id: "", name: "Todos", count: 2 }, { id: "late", name: "Em atraso", count: 1 }],
                onChange: (id) => setFilter(id || "all"),
                onClear: () => setFilter("all"),
              }}
              get={() => multi}
              set={(_k, v) => setMulti(v)}
              clear={() => { setMulti(""); setPeriod(["", ""]); }}
              extraActive={period[0] ? 1 : 0}
              extra={<PeriodFilter from={period[0]} to={period[1]} onChange={(a, b) => setPeriod([a, b])} />}
            />
            <Button className="h-10 min-h-10">Nova matrícula</Button>
          </div>
          <span className="sr-only">{csv(multi).length}</span>
        </div>
        <FilterChips
          chips={[
            { id: "q", text: "Situação do aluno: Em atraso", onRemove: noop },
            { id: "m", text: "Modalidade: Judô", onRemove: noop },
          ]}
          onClear={noop}
        />
        <ListTabs label="Abas da lista" tabs={[{ id: "open", label: "Abertas", count: 4 }, { id: "done", label: "Concluídas", count: 9 }]} active="open" onSelect={noop} />
        <ListSummary items={[{ label: "Total do filtro", value: "R$ 1.200,00" }, { label: "Em aberto", value: "R$ 800,00" }, { label: "Pago", value: "R$ 400,00" }]} />
        <TotalsCards label="Cartões de totais"
          cards={[
            {
              id: "total",
              label: "Total",
              value: "R$ 1.500,00",
              hint: "5 cobranças",
              composition: [
                { label: "Pago", valueText: "R$ 400,00", cents: 40000, tone: "ok" },
                { label: "Em aberto", valueText: "R$ 800,00", cents: 80000, tone: "warn" },
                { label: "Outras", valueText: "R$ 300,00", cents: 30000, tone: "muted" },
              ],
              help: "Outras: canceladas, renegociadas e estornadas. Não entram em Pago nem em Em aberto.",
            },
            { id: "open", label: "Em aberto", value: "R$ 800,00", hint: "R$ 200,00 em atraso", onClick: noop, active: true },
            { id: "paid", label: "Pago", value: "R$ 400,00", onClick: noop },
          ]}
        />
        <div className="overflow-hidden rounded-card border bg-card">
          <DataTable
            list
            columns={[...COLUMNS, { key: "acoes", label: "Ações", hideLabel: true, render: (r: (typeof ROWS)[number]) => <RowMenu label={`Ações de ${r.nome}`} actions={[{ key: "edit", label: "Editar", onSelect: noop }, { key: "cancel", label: "Cancelar", danger: true, onSelect: noop }]} /> }]}
            rows={ROWS}
            rowKey={(r) => r.id}
            order="nome"
            onOrder={noop}
            onRowClick={noop}
          />
        </div>
        <SelectionBar count={selected.length} onClear={() => setSelected([])}>
          <Button className="min-h-11">Graduar</Button>
          <Button variant="dangerSolid" className="min-h-11">Cancelar</Button>
        </SelectionBar>
        {first && <ListFooter page={1} pages={6} total={131} size={25} onPage={noop} onSize={noop} />}
      </Section>
      <Section heading="h2" title={`Moldura da gestão (${theme})`}>
        <div className="flex flex-wrap items-center gap-4">
          <BrandMark org="Academia Leão" />
          {/* Seletor de unidade no alto do menu lateral (issue 891): várias unidades, uma só e recolhido (só a foto). */}
          {[
            { v: "side" as const, units: [{ id: "a", name: "Tijuca", coverUrl: MOCK_COVER }, { id: "b", name: "Barra" }], all: true },
            { v: "side" as const, units: [{ id: "a", name: "Tijuca", coverUrl: MOCK_COVER }], all: false },
            { v: "rail" as const, units: [{ id: "a", name: "Tijuca", coverUrl: MOCK_COVER }, { id: "b", name: "Barra" }], all: false },
          ].map((s, i) => (
            <div key={i} className={`${s.v === "rail" ? "w-18" : "w-62"} rounded-card bg-sidebar p-2 text-sidebar-foreground`}>
              <UnitMenu status="ready" variant={s.v} units={s.units} allUnits={s.all} selected="a" onSelect={noop} onRetry={noop} />
            </div>
          ))}
        </div>
        {/* Menu do avatar (RF-ACE-10): o mesmo na gestão e no portal; clique no avatar abre Minha conta, Trocar academia ou área, Tema e Sair. */}
        <ThemeProvider>
          <div className="mt-4 flex flex-wrap items-start gap-4">
            <UserMenu name="Ana Souza" roleLabel="Coordenador" onLogout={noop} switchLink />
            <div className="rounded-card bg-sidebar p-2 text-sidebar-foreground">
              <UserMenu bar name="Ana Souza" roleLabel="Aluno" onLogout={noop} switchLink />
            </div>
          </div>
        </ThemeProvider>
      </Section>
      <Section heading="h2" title={`Modelo de Ficha (${theme})`}>
        <MaybeRouter>
          <Breadcrumb
            groups={[{ id: "people", label: "Pessoas", items: [{ id: "students", label: "Alunos", href: "/alunos" }] }]}
            activeId="students"
            trail={[{ label: "Ana Souza" }]}
            label={`Trilha (${theme})`}
          />
        </MaybeRouter>
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-center gap-4">
            <Avatar name="Ana Souza" size="lg" decorative />
            <div className="min-w-0">
              <p className="font-heading text-[28px] font-semibold uppercase leading-none">Ana Souza</p>
              <p className="mt-1 text-sm text-muted-foreground">12 anos · Aluno desde 03/2024 · Tijuca</p>
              <div className="mt-2 flex flex-wrap gap-1">
                <StatusBadge status="ACTIVE" label="Ativo" />
                <StatusBadge status="CURRENT" label="Em dia" />
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary">Cobrar</Button>
          </div>
          <Tabs
            label={`Abas da ficha (${theme})`}
            tabs={[
              { id: "resumo", label: "Resumo", content: <p>Resumo do aluno</p> },
              { id: "matricula", label: "Matrícula", content: <p>Matrícula</p> },
            ]}
          />
        </div>
      </Section>
      <Section heading="h2" title={`Modelo de Formulário (${theme})`}>
        <FormDemo theme={theme} />
      </Section>
      <Section heading="h2" title={`Gaveta e Janela (${theme})`}>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setModal(true)}>Abrir janela</Button>
          <Button variant="secondary" onClick={() => setConfirm(true)}>Abrir confirmação</Button>
          <Button variant="secondary" onClick={() => setPanel(true)}>Abrir painel</Button>
          <Button variant="secondary" onClick={() => setDrawer(true)}>Abrir gaveta</Button>
          <Popover label="Popover" trigger={(p) => <Button variant="secondary" {...p}>Abrir popover</Button>}>{() => <p>Conteúdo do popover</p>}</Popover>
        </div>
        <Modal open={modal} onOpenChange={setModal} title="Janela" size="sm" footer={<><Button variant="ghost" className="min-h-11" onClick={() => setModal(false)}>Cancelar</Button><Button className="min-h-11" onClick={() => setModal(false)}>Salvar</Button></>}>
          <p>Conteúdo</p>
        </Modal>
        <ConfirmDialog open={confirm} onOpenChange={setConfirm} tone="danger" size="sm" subtitle="Ação sensível" title="Desativar" summary="Vai desativar." summaryItems={["Encerra matrículas"]} typedText="DESATIVAR" confirmLabel="Sim, desativar" onConfirm={noop} />
        <Drawer open={drawer} onOpenChange={setDrawer} title="Gaveta" eyebrow="Turma" action={{ label: "Registrar pagamento", onClick: () => setDrawer(false) }} moreActions={[{ key: "a", label: "Enviar lembrete", onSelect: noop }, { key: "b", label: "Renegociar", onSelect: noop }, { key: "c", label: "Cancelar cobrança", onSelect: noop, danger: true }]}>
          <p>Conteúdo</p>
        </Drawer>
        <SidePanel open={panel} onOpenChange={setPanel} title="Ficha" tabs={[{ id: "a", label: "Dados", content: <p>Dados</p> }]} />
      </Section>
      <Section heading="h2" title={`Ficha (${theme})`}>
        <FichaDemo theme={theme} />
      </Section>
      <Section heading="h2" title={`Agenda: coluna do dia (${theme})`}>
        <div className="grid grid-cols-3 gap-2">
          <div className="flex min-w-0 flex-col gap-2">
            <DayColumn
              items={[
                { id: "1", date: "2026-11-09", startsAt: "07:00", endsAt: "08:00", name: "Jiu-Jitsu · Adulto · Seg 7h", teacher: "Ana Souza", color: "hsl(210 60% 45%)", lines: ["12 alunos"], badges: [{ label: "Substituição", tone: "info" }] },
                { id: "2", date: "2026-11-09", startsAt: "19:00", endsAt: "20:30", name: "Judô · Infantil", teacher: "Bruno Lima", color: "hsl(30 60% 45%)", cancelled: true },
              ]}
            />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <DayColumn items={[]} noClass={[{ id: "n", date: "2026-11-10", reason: "Feriado municipal" }]} />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <DayColumn items={[]} />
          </div>
        </div>
      </Section>
      <Section heading="h2" title={`Estados (${theme})`}>
        <LoadingState />
        <EmptyState title="Vazio" text="Nada aqui" action={<Button>Criar</Button>} />
        <ErrorState onRetry={noop} />
        <ForbiddenState />
        <LoadingState variant="card" />
        <EmptyState variant="card" title="Vazio" text="Nada aqui" action={<Button>Criar</Button>} />
        <ErrorState variant="card" onRetry={noop} secondary={<Button variant="secondary">Falar com o suporte</Button>} />
        <ForbiddenState variant="card" action={<Button variant="secondary">Ir para o Início</Button>} />
        <BlockedState title="Não dá para desativar" text="Resolva o que impede." actions={<Button>Entendi</Button>}>
          <BlockerChecklist label="O que impede agora" items={[{ text: "Turma ativa" }, { text: "Cobranças em dia", ok: true }]} />
        </BlockedState>
        <LinkExpiredState title="Link vencido" text="Este link valia por 1 hora." actions={<><Button>Enviar um link novo</Button><Button variant="ghost">Voltar para o login</Button></>}>
          <input aria-label="E-mail" readOnly defaultValue="ana@exemplo.test" className="min-h-11 w-full rounded-md border bg-background px-3" />
        </LinkExpiredState>
      </Section>
      <Section heading="h2" title={`Erros (${theme})`}>
        <div data-erros className="flex flex-col gap-3">
        <ActionError error={new ApiError(500, "INTERNAL_ERROR", [], "a1b2c3d4-exemplo")} />
        <ActionError error={new ApiError(409, "CHARGE_NOT_PAYABLE")} action={{ label: "Atualizar a Lista", onClick: noop }} />
        <ActionError error={new ApiError(429, "TOO_MANY_REQUESTS")} />
        <TraceCode traceId="a1b2c3d4" />
        <HowToFix steps={["Aguarde alguns minutos.", "Tente de novo."]} />
        <SystemScreen preview problem="down" onRetry={noop} onHome={noop} />
        <SystemScreen preview problem="crash" onRetry={noop} onHome={noop} onSupport={noop} />
        </div>
      </Section>
      <Section heading="h2" title={`Movimento (${theme})`}>
        <p className="text-sm text-muted-foreground">Botão: hover e clique (escurece e encolhe 2%) iguais em toda variante. Esqueleto no formato do modelo. Aviso, janela e gaveta aparecem nas seções acima; tudo para com "reduzir movimento".</p>
        <div className="flex flex-wrap items-center gap-2">
          {VARIANTS.map((v) => (
            <Button key={v} variant={v}>Clique {v}</Button>
          ))}
          <Button loading>Salvando</Button>
          <Button disabled>Sem efeito</Button>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <ListSkeleton />
          <RecordSkeleton />
          <FormSkeleton />
        </div>
      </Section>
      <Section heading="h2" title={`Área de anexo (${theme})`}>
        <FileDrop label="Comprovante (vazio)" accept="image/png,application/pdf" onFile={noop} onRemove={noop} />
        <FileDrop label="Comprovante (anexado)" accept="image/png,application/pdf" fileName="certificado-faixa.pdf" onFile={noop} onRemove={noop} />
        <FileDrop label="Comprovante (com erro)" accept="image/png,application/pdf" error="Envie JPG, PNG, WebP ou PDF de até 5 MB." onFile={noop} onRemove={noop} />
      </Section>
    </div>
  );
}

// Modelo de Formulário (issue 894): o bloco seguinte aparece quando o anterior está válido, erro na hora, endereço recolhido e rodapé fixo (FormFooter, dentro do FormPage).
function FormDemo({ theme }: { theme: string }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState<AddressValue>({ postalCode: "", street: "", number: "", complement: "", district: "", city: "", state: "" });
  const labels = { postalCode: "CEP", street: "Rua", number: "Número", complement: "Complemento", district: "Bairro", city: "Cidade", state: "UF", stateChoose: "Escolha" };
  return (
    <FormPage
      footer={
        <>
          <Button variant="outline" className="min-h-11">Cancelar</Button>
          <Button className="min-h-11">Salvar</Button>
        </>
      }
    >
      <FormCard title={`Dados pessoais (${theme})`}>
        <div className="flex items-center gap-3">
          <Avatar name={name || "Novo"} tone="neutral" size="lg" decorative />
          <Field label={`Nome do aluno (${theme})`} required hint="O próximo bloco aparece com o nome preenchido">
            {(c) => <Input {...c} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
        </div>
      </FormCard>
      <FormBlock open={name.trim().length >= 2}>
        <FormCard title={`Endereço (${theme})`}>
          <OptionalBlock label="Adicionar Endereço">
            <AddressFields value={address} onChange={setAddress} errors={{ number: "Informe o número." }} labels={labels} />
          </OptionalBlock>
        </FormCard>
      </FormBlock>
    </FormPage>
  );
}

// Modelo de Ficha (issue 893): uma ação visível, as outras no "⋯" (a destrutiva por último, em vermelho), abas, cartões iguais e "Última alteração" no fim.
function FichaDemo({ theme }: { theme: string }) {
  const noop = () => {};
  const [tab, setTab] = useState("resumo");
  return (
    <RecordPage
      avatar={<PersonAvatar name="Ana Souza" photoUrl={null} size="lg" />}
      title="Ana Souza"
      subtitle="Professora · Unidade Centro · Com acesso"
      badges={<StatusBadge status="ACTIVE" label="Ativo" />}
      primaryAction={<RecordEditButton onClick={noop} />}
      actions={[{ key: "resend", label: "Reenviar convite", onSelect: noop }]}
      destructive={{ key: "off", label: "Inativar", onSelect: noop }}
      tabsLabel="Abas da ficha"
      tab={tab}
      onTabChange={setTab}
      lastChange={{ at: "2026-03-10T15:00:00Z", by: "Bia Lima" }}
      tabs={[
        {
          id: "resumo",
          label: "Resumo",
          content: (
            <div className="flex flex-col gap-4">
              <RecordSection title={`Contato (${theme})`}>
                <RecordFields>
                  <RecordField label="Celular">(11) 98888-7777</RecordField>
                  <RecordField label="E-mail">ana@exemplo.test</RecordField>
                </RecordFields>
              </RecordSection>
              <RecordSection title={`Sobre (${theme})`}>
                <p className="text-sm">Professora de Jiu-Jitsu desde 2012.</p>
              </RecordSection>
            </div>
          ),
        },
        { id: "turmas", label: "Turmas", content: <p className="text-sm">Jiu-Jitsu Adulto · Seg e Qua 19h</p> },
      ]}
    />
  );
}

// Na rota o roteador do app já existe; no teste unitário não.
function MaybeRouter({ children }: { children: ReactNode }) {
  return useInRouterContext() ? <>{children}</> : <MemoryRouter>{children}</MemoryRouter>;
}

// Dispara os três avisos (só desenvolvimento): o teste visual abre o canto inferior com eles.
function ToastDemo() {
  const toast = useToast();
  return (
    <Button
      className="mt-3"
      variant="secondary"
      onClick={() => {
        toast.success("Aluno salvo.");
        toast.warn("Confira o telefone.");
        toast.error("Não foi possível salvar.");
      }}
    >
      Mostrar avisos
    </Button>
  );
}

// Capa de exemplo (imagem fixa, sem arquivo).
const MOCK_COVER =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 4 3'><rect width='4' height='3' fill='%2394a3b8'/><rect y='2' width='4' height='1' fill='%2364748b'/></svg>";

export default function Vitrine() {
  return (
    <ToastProvider>
    <main data-vitrine className="min-h-screen bg-background p-4 text-foreground">
      <PageHeader title="Vitrine" subtitle="Peças do padrão do sistema nos dois temas (só desenvolvimento)" />
      {[
        ["Tema claro", ""],
        ["Tema escuro", "dark"],
      ].map(([name, cls]) => (
        <Card key={name} title={name} heading="h2" className="mt-4">
          <div className={`${cls} rounded-card bg-background p-4 text-foreground`}>
            <Pieces theme={name} first={!cls} />
          </div>
        </Card>
      ))}
    </main>
    </ToastProvider>
  );
}
