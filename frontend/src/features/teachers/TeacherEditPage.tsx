import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";
import { FormFooter } from "@/components/ui/form-footer";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { EmptyState, ErrorState, ForbiddenState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { hrefOf } from "@/routes";
import { TeacherForm } from "./TeacherForm";
import { useTeacher, useTeacherOptions } from "./useTeachers";

// RF-PRO-03 e RNF-59: edição do professor como tela (modelo Formulário), com trilha e Salvar e Cancelar fixos embaixo.
// Salvar e cancelar voltam ao painel com a consulta da lista; o servidor reconfere tudo (inclusive o alcance).
export function TeacherEditPage() {
  const { t } = useTranslation();
  const { id = "" } = useParams();
  const { search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const loaded = useTeacher(id);
  const options = useTeacherOptions(loaded.status === "ready");
  const list = useListTo("/professores");
  const panel = hrefOf("teacherPanel", { id }) + listSearch(search);
  useScreenTrail({ list, parts: [{ label: loaded.teacher?.name ?? t("teachers.panel.eyebrow"), to: panel }, { label: t("teachers.edit.title") }] });
  const retry = () => {
    loaded.retry();
    options.retry();
  };
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("teachers.edit.title")} />
      {(loaded.status === "loading" || (loaded.status === "ready" && options.status === "loading")) && <LoadingState shape="form" />}
      {loaded.status === "forbidden" && <ForbiddenState />}
      {loaded.status === "notFound" && <EmptyState title={t("teachers.panel.notFoundTitle")} text={t("teachers.panel.notFoundText")} />}
      {(loaded.status === "error" || (loaded.status === "ready" && options.status === "error")) && <ErrorState onRetry={retry} />}
      {loaded.teacher && options.options && (
        <TeacherForm
          key={loaded.teacher.id}
          teacher={loaded.teacher}
          options={options.options}
          heading="h2"
          renderFooter={(buttons) => <FormFooter>{buttons}</FormFooter>}
          onClose={() => void navigate(panel)}
          onSaved={() => toast.success(t("teachers.form.saved"))}
          onLeft={() => {
            void navigate(list);
            toast.success(t("teachers.form.left", { name: loaded.teacher?.name }));
          }}
        />
      )}
    </div>
  );
}
