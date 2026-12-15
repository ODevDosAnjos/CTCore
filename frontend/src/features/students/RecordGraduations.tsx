import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RegisterGraduationDialog } from "@/features/graduations/RegisterGraduationDialog";

// D4 (item 467): o histórico do aluno ainda não está no contrato; a aba mostra o texto do canvas e o registro (RF-GRA-02).
export function RecordGraduations({ studentId, studentName, canRegister, onChanged }: { studentId: string; studentName: string; canRegister: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const [registering, setRegistering] = useState(false);
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">{t("students.record.graduations.text")}</p>
      {canRegister && (
        <Button className="min-h-11" onClick={() => setRegistering(true)}>
          <Plus aria-hidden="true" />
          {t("graduationList.register.button")}
        </Button>
      )}
      {registering && <RegisterGraduationDialog fixed={{ id: studentId, name: studentName }} onClose={() => setRegistering(false)} onDone={onChanged} />}
    </div>
  );
}
