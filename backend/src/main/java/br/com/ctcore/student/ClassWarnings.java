package br.com.ctcore.student;

import br.com.ctcore.trainingclass.TrainingClasses.AgeRangeRef;

/**
 * RF-MAT-02: faixa etária da turma escolhida na matrícula. A faixa só avisa: fora dela o servidor pede a confirmação da gestão (RN-MAT-23,
 * {@link AgeConfirmation}), pelo mesmo {@link #outOfRange}. A turma não tem limite de alunos (issue 1282).
 */
public record ClassWarnings(int studentAge, AgeRangeRef ageRange, boolean ageOutOfRange) {
    /** RN-MOD-07: fora da faixa quando a turma tem faixa e a idade é menor que a mínima ou maior que a máxima. */
    static boolean outOfRange(int age, AgeRangeRef range) {
        return range != null && (age < range.minAge() || (range.maxAge() != null && age > range.maxAge()));
    }
}
