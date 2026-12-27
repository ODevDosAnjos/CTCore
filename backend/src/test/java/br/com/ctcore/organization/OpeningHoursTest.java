package br.com.ctcore.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.organization.OpeningHours.Period;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class OpeningHoursTest {
    private static void refuses(List<Period> periods, String field) {
        assertThatThrownBy(() -> OpeningHours.validated(periods)).isInstanceOfSatisfying(ApiValidationException.class,
                e -> assertThat(e.fields.get(0).field()).isEqualTo(field));
    }

    @Test
    @DisplayName("#627 CA5: dois períodos na segunda e domingo sem período; volta em ordem de dia e de início; nulo é lista vazia")
    void accepts() {
        var sorted = OpeningHours.validated(List.of(new Period(7, "09:00", "12:00"), new Period(1, "16:00", "22:00"), new Period(1, "06:00", "12:00")));
        assertThat(sorted).containsExactly(new Period(1, "06:00", "12:00"), new Period(1, "16:00", "22:00"), new Period(7, "09:00", "12:00"));
        assertThat(OpeningHours.validated(null)).isEmpty();
        assertThat(OpeningHours.parse(OpeningHours.json(sorted))).isEqualTo(sorted);
        assertThat(OpeningHours.text(sorted)).isEqualTo("1 06:00-12:00; 1 16:00-22:00; 7 09:00-12:00");
    }

    @Test
    @DisplayName("#627 CA6: encostados (08:00-12:00 e 12:00-14:00) e 4 períodos num dia são aceitos")
    void touching() {
        assertThat(OpeningHours.validated(List.of(new Period(2, "12:00", "14:00"), new Period(2, "08:00", "12:00")))).hasSize(2);
        assertThat(OpeningHours.validated(List.of(new Period(3, "06:00", "07:00"), new Period(3, "08:00", "09:00"), new Period(3, "10:00", "11:00"),
                new Period(3, "12:00", "13:00"), new Period(4, "06:00", "07:00")))).hasSize(5);
    }

    @Test
    @DisplayName("#627 CA6: início igual ou depois do fim, hora fora de HH:mm, dia fora de 1 a 7, sobreposição e 5 no dia apontam openingHours[i]")
    void refuses() {
        Period ok = new Period(1, "06:00", "07:00");
        refuses(List.of(ok, new Period(1, "12:00", "12:00")), "openingHours[1]");
        refuses(List.of(new Period(1, "13:00", "12:00")), "openingHours[0]");
        for (String bad : new String[] {"25:00", "8:00", "08:60", "", null, "08:00:00"}) refuses(List.of(ok, new Period(2, bad, "23:00")), "openingHours[1]");
        refuses(List.of(new Period(2, "08:00", "24:00")), "openingHours[0]");
        for (Integer day : new Integer[] {0, 8, null}) refuses(List.of(new Period(day, "08:00", "09:00")), "openingHours[0]");
        refuses(List.of(new Period(1, "11:00", "14:00"), ok, new Period(1, "08:00", "12:00")), "openingHours[0]");
        refuses(List.of(new Period(5, "08:00", "18:00"), new Period(5, "09:00", "10:00")), "openingHours[1]");
        List<Period> five = new ArrayList<>();
        for (int h = 6; h < 11; h++) five.add(new Period(6, String.format("%02d:00", h), String.format("%02d:30", h)));
        refuses(five, "openingHours[4]");
        var withNull = new ArrayList<Period>();
        withNull.add(null);
        refuses(withNull, "openingHours[0]");
    }
}
