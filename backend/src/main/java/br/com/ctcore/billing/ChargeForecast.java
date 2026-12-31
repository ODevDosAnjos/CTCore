package br.com.ctcore.billing;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** RN-MAT-26: as cobranças que uma matrícula (ou um lote) vai criar, agora e depois, para a gestão conferir antes de gravar. */
public record ChargeForecast(int count, long totalCents, List<Item> charges) {
    /** {@code bornOn} nulo: nasce na conclusão; senão, é o dia em que a tarefa diária a cria. */
    public record Item(String type, UUID unitId, UUID modalityId, LocalDate dueOn, LocalDate bornOn, int proratedDays, long amountCents) {}

    /** A quantidade e o total que a tela mostrou. */
    public record Confirmation(Integer count, Long totalCents) {}

    /** Só o que tem valor vira cobrança (RN-COB-04). */
    public static ChargeForecast of(List<Item> items) {
        List<Item> charged = items.stream().filter(i -> i.amountCents() > 0).toList();
        return new ChargeForecast(charged.size(), charged.stream().mapToLong(Item::amountCents).sum(), charged);
    }

    /**
     * A primeira mensalidade de quem já treina, com a mesma conta da geração. Nasce 10 dias antes do vencimento e nunca antes de amanhã, porque a tarefa de
     * hoje já rodou; o benefício é o válido nesse dia (RN-COB-03).
     *
     * @param schedule de onde segue a modalidade ({@link EnrollmentSchedule#alreadyTraining})
     * @param day o dia de vencimento do aluno
     */
    public static Item later(UUID unitId, UUID modalityId, UUID planId, long planCents, ChargePricing.BenefitTerms benefit, EnrollmentSchedule.Result schedule,
            int day, LocalDate today) {
        var slice = EnrollmentSchedule.regular(schedule.nextPeriodStart(), schedule.nextDueOn(), day);
        LocalDate born = MonthlyGeneration.bornOn(today.plusDays(1), slice.dueOn());
        var month = ChargePricing.compose(planId, planCents, benefit, born);
        long amount = ChargePricing.charge(month, slice.fullMonths(), slice.days()).amountCents();
        return new Item("MONTHLY", unitId, modalityId, slice.dueOn(), born, slice.days(), amount);
    }

    /** Nada é gravado sem a gestão confirmar a quantidade e o total que vão nascer: ausente ou diferente, 409. */
    public void requireConfirmed(Confirmation seen) {
        if (seen == null || seen.count() == null || seen.totalCents() == null || seen.count() != count || seen.totalCents() != totalCents) {
            throw new ApiStatusException(ErrorCode.CHARGES_NOT_CONFIRMED,
                    List.of(new ApiError.Field("confirmedCharges", "confira de novo as cobranças que vão nascer")));
        }
    }
}
