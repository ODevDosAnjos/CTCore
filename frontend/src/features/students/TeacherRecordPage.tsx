import { useLocation, useParams } from "react-router";
import { StudentRecordPage } from "./StudentRecordPanel";

// RF-ALU-03 e RNF-59: ficha "Visão do Professor", aberta pela aula (gaveta da agenda), como tela irmã da agenda;
// "Voltar para a aula" leva à gaveta da aula, na mesma semana. A moldura do Professor não tem trilha. A barreira é o servidor.
export function TeacherRecordPage() {
  const { id = "", studentId = "" } = useParams();
  const { search } = useLocation();
  return <StudentRecordPage studentId={studentId} back={{ pathname: `/agenda/aulas/${id}`, search }} />;
}
