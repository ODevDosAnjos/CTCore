package br.com.ctcore.student;

import br.com.ctcore.trainingclass.TrainingClasses.AgeRangeRef;

/**
 * RF-MAT-02: faixa etária e capacidade da turma escolhida na matrícula. A capacidade só informa (RN-TUR-02); a faixa fora impede a matrícula e a troca de
 * turma no servidor (RN-MAT-23, #659), pelo mesmo {@link #outOfRange}.
 */
public record ClassWarnings(int studentAge, AgeRangeRef ageRange, boolean ageOutOfRange, Integer capacity, int activeStudents, boolean overCapacity) {
    /** RN-MOD-07: fora da faixa quando a turma tem faixa e a idade é menor que a mínima ou maior que a máxima. */
    static boolean outOfRange(int age, AgeRangeRef range) {
        return range != null && (age < range.minAge() || (range.maxAge() != null && age > range.maxAge()));
    }

    /** D1: avisa quando esta matrícula faria a turma passar da capacidade; quem já está ativo nela não conta de novo. */
    static boolean over(int active, boolean alreadyIn, Integer capacity) {
        return capacity != null && active + (alreadyIn ? 0 : 1) > capacity;
    }
}
