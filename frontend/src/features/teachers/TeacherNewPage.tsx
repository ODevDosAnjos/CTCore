import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router";
import { FormFooter } from "@/components/ui/form-footer";
import { useScreenTrail } from "@/components/layout/screenTrail";
import { listSearch, useListTo } from "@/components/query/useListTo";
import { ErrorState, LoadingState } from "@/components/states";
import { PageHeader } from "@/components/ui/page-header";
import { useToast } from "@/components/ui/toast";
import { hrefOf } from "@/routes";
import { TeacherForm } from "./TeacherForm";
import { useTeacherOptions } from "./useTeachers";

// RF-PRO-03 e RNF-59: cadastro do professor como tela (modelo Formulário), com trilha e Salvar e Cancelar fixos embaixo.
// Cancelar volta à lista com a consulta; salvar abre a ficha do professor novo (o formulário chama onClose e depois onSaved, então a ficha troca o passo da lista).
export function TeacherNewPage() {
  const { t } = useTranslation();
  const { search } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const options = useTeacherOptions(true);
  const list = useListTo("/professores");
  useScreenTrail({ list, parts: [{ label: t("teachers.new.title") }] });
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t("teachers.new.title")} />
      {options.status === "loading" && <LoadingState shape="form" />}
      {options.status === "error" && <ErrorState onRetry={options.retry} />}
      {options.options && (
        <TeacherForm
          key="new"
          options={options.options}
          heading="h2"
          renderFooter={(buttons) => <FormFooter>{buttons}</FormFooter>}
          onClose={() => void navigate(list)}
          onSaved={(saved) => {
            toast.success(t("teachers.form.created"));
            void navigate(hrefOf("teacherPanel", { id: saved.id }) + listSearch(search), { replace: true });
          }}
        />
      )}
    </div>
  );
}
