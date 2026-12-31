package br.com.ctcore.billing;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.billing.EnrollmentSchedule.Period;
import br.com.ctcore.billing.EnrollmentSchedule.Result;
import br.com.ctcore.billing.EnrollmentSchedule.Slice;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** RN-INA-05, RN-PLA-10 (#1276): o que a volta cobra. Aluno do dia 12, mensalidade de R$ 160,00, ano de 2027. */
class EnrollmentScheduleReturnTest {
    private static final int DAY = 12;

    private static LocalDate d(String date) {
        return LocalDate.parse(date);
    }

    private static Period period(String start, String end) {
        return new Period(d(start), d(end));
    }

    private static long cents(Slice slice, long net) {
        var month = ChargePricing.compose(UUID.randomUUID(), net, null, slice.dueOn());
        return ChargePricing.charge(month, slice.fullMonths(), slice.days()).amountCents();
    }

    @ParameterizedTest(name = "volta em {0}: {2} dias, {3} meses, {4} centavos (com 10%: {5})")
    @CsvSource({
            "2027-04-11, 2027-04-12, 1, 0, 533, 480",
            "2027-04-12, 2027-05-12, 0, 1, 16000, 14400",
            "2027-04-13, 2027-05-12, 29, 0, 15466, 13920",
            "2027-04-20, 2027-05-12, 22, 0, 11733, 10560",
            "2027-05-05, 2027-05-12, 7, 0, 3733, 3360",
            "2027-05-20, 2027-06-12, 23, 0, 12266, 11040",
    })
    void daysUntilTheNextDueDate(String today, String end, int days, int months, long full, long discounted) {
        // Nada cobrado de hoje em diante: o último período pago acabou em 12/04 (na véspera do vencimento, um dia antes).
        LocalDate from = d(today).isBefore(d("2027-04-12")) ? d(today) : d("2027-04-12");

        Result r = EnrollmentSchedule.onReturn(d(today), DAY, from, List.of(), List.of());

        assertThat(r.first()).isEqualTo(new Slice(d(today), d(end), d(today), months, days));
        assertThat(r.nextPeriodStart()).isEqualTo(d(end));
        assertThat(r.nextDueOn()).isEqualTo(d(end));
        assertThat(cents(r.first(), 16000)).isEqualTo(full);
        assertThat(cents(r.first(), 14400)).isEqualTo(discounted);
    }

    @Test
    @DisplayName("Mensalidade viva que contém hoje: nada a cobrar e as datas ficam; no primeiro dia fora dela, cobra")
    void coveredByALiveCharge() {
        var march = List.of(period("2027-03-12", "2027-04-12"));
        for (String today : new String[] {"2027-03-25", "2027-04-11"}) {
            Result r = EnrollmentSchedule.onReturn(d(today), DAY, d("2027-04-12"), march, List.of());
            assertThat(r.first()).as(today).isNull();
            assertThat(r.nextPeriodStart()).isEqualTo(d("2027-04-12"));
            assertThat(r.nextDueOn()).isEqualTo(d("2027-04-12"));
        }
        assertThat(EnrollmentSchedule.onReturn(d("2027-04-12"), DAY, d("2027-04-12"), march, List.of()).first()).isNotNull();
    }

    @Test
    @DisplayName("Data adiante sem cobrança (já treina aqui) cobre; com uma cancelada contendo hoje, não cobre")
    void aheadWithoutCharge() {
        Result covered = EnrollmentSchedule.onReturn(d("2027-04-20"), DAY, d("2027-05-12"), List.of(), List.of());
        assertThat(covered.first()).isNull();
        assertThat(covered.nextDueOn()).isEqualTo(d("2027-05-12"));

        Result canceled = EnrollmentSchedule.onReturn(d("2027-04-20"), DAY, d("2027-05-12"), List.of(), List.of(period("2027-04-12", "2027-05-12")));
        assertThat(canceled.first()).isEqualTo(new Slice(d("2027-04-20"), d("2027-05-12"), d("2027-04-20"), 0, 22));
    }

    @Test
    @DisplayName("Período vivo à frente encurta a conta, e as datas seguem do fim dele")
    void liveChargeAhead() {
        Result r = EnrollmentSchedule.onReturn(d("2027-04-20"), DAY, d("2027-04-12"), List.of(period("2027-05-12", "2027-06-12")), List.of());
        assertThat(r.first()).isEqualTo(new Slice(d("2027-04-20"), d("2027-05-12"), d("2027-04-20"), 0, 22));
        assertThat(r.nextPeriodStart()).isEqualTo(d("2027-06-12"));
        assertThat(r.nextDueOn()).isEqualTo(d("2027-06-12"));

        Result before = EnrollmentSchedule.onReturn(d("2027-04-20"), DAY, d("2027-04-12"), List.of(period("2027-04-25", "2027-05-12")), List.of());
        assertThat(before.first()).isEqualTo(new Slice(d("2027-04-20"), d("2027-04-25"), d("2027-04-20"), 0, 5));
        assertThat(before.nextPeriodStart()).isEqualTo(d("2027-05-12"));
    }

    @Test
    @DisplayName("Fevereiro, virada de ano e dia mudado durante o bloqueio")
    void calendarEdges() {
        Result february = EnrollmentSchedule.onReturn(d("2027-02-28"), 28, d("2027-02-28"), List.of(), List.of());
        assertThat(february.first()).isEqualTo(new Slice(d("2027-02-28"), d("2027-03-28"), d("2027-02-28"), 1, 0));

        Result year = EnrollmentSchedule.onReturn(d("2027-12-20"), DAY, d("2027-11-12"), List.of(), List.of());
        assertThat(year.first()).isEqualTo(new Slice(d("2027-12-20"), d("2028-01-12"), d("2027-12-20"), 0, 23));

        // O dia passou a 5 enquanto a modalidade estava bloqueada: a volta vai até o primeiro dia 5.
        Result moved = EnrollmentSchedule.onReturn(d("2027-04-20"), 5, d("2027-04-12"), List.of(), List.of());
        assertThat(moved.first()).isEqualTo(new Slice(d("2027-04-20"), d("2027-05-05"), d("2027-04-20"), 0, 15));
        assertThat(moved.nextDueOn()).isEqualTo(d("2027-05-05"));
    }
}
