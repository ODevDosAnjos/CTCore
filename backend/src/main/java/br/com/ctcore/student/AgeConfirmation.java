package br.com.ctcore.student;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * RN-MAT-23: a turma fora da faixa etária do aluno, como a gestão viu e confirmou. A confirmação só vale se o servidor, hoje, vê os quatro valores iguais;
 * {@code maxAge} é nulo na faixa sem teto.
 */
public record AgeConfirmation(UUID classId, Integer studentAge, Integer minAge, Integer maxAge) {
    /** O texto do aviso, o mesmo das telas. */
    String message() {
        return "Fora da faixa etária da turma: " + studentAge + (studentAge == 1 ? " ano" : " anos") + ", faixa "
                + (maxAge == null ? minAge + " ou mais" : minAge + " a " + maxAge);
    }

    /** O que a auditoria guarda; {@code LinkedHashMap} porque a máxima pode ser nula. */
    Map<String, Object> audit() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("classId", classId.toString());
        out.put("studentAge", studentAge);
        out.put("minAge", minAge);
        out.put("maxAge", maxAge);
        return out;
    }
}
