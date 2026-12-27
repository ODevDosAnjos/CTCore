package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiValidationException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.regex.Pattern;
import java.util.stream.IntStream;

/**
 * RF-ORG-04 (#627, D3): horário de funcionamento da unidade. Zero ou mais períodos por dia (dia sem período = fechado), dia de 1 a 7
 * (ISO, 1 = segunda), início antes do fim em HH:mm, sem sobreposição no mesmo dia (encostados valem) e no máximo 4 por dia.
 */
public final class OpeningHours {
    static final int MAX_PER_DAY = 4;
    private static final Pattern TIME = Pattern.compile("([01][0-9]|2[0-3]):[0-5][0-9]");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Comparator<Period> ORDER = Comparator.comparing(Period::weekday).thenComparing(Period::start);

    public record Period(Integer weekday, String start, String end) {}

    private OpeningHours() {}

    /** Confere e ordena por dia e início; nulo vira lista vazia. O erro aponta {@code openingHours[i]}, com o índice enviado. */
    static List<Period> validated(List<Period> sent) {
        if (sent == null) return List.of();
        for (int i = 0; i < sent.size(); i++) {
            Period p = sent.get(i);
            String field = "openingHours[" + i + "]";
            if (p == null || p.weekday() == null || p.weekday() < 1 || p.weekday() > 7) throw new ApiValidationException(field, "dia da semana de 1 a 7");
            if (!time(p.start()) || !time(p.end())) throw new ApiValidationException(field, "horário no formato HH:mm");
            if (p.start().compareTo(p.end()) >= 0) throw new ApiValidationException(field, "o início precisa ser antes do fim");
        }
        List<Integer> order = IntStream.range(0, sent.size()).boxed().sorted(Comparator.comparing(sent::get, ORDER)).toList();
        int perDay = 0;
        for (int k = 0; k < order.size(); k++) {
            Period p = sent.get(order.get(k));
            Period previous = k == 0 ? null : sent.get(order.get(k - 1));
            boolean sameDay = previous != null && previous.weekday().equals(p.weekday());
            perDay = sameDay ? perDay + 1 : 1;
            String field = "openingHours[" + order.get(k) + "]";
            if (perDay > MAX_PER_DAY) throw new ApiValidationException(field, "no máximo " + MAX_PER_DAY + " períodos por dia");
            if (sameDay && previous.end().compareTo(p.start()) > 0) throw new ApiValidationException(field, "período sobreposto a outro do mesmo dia");
        }
        return order.stream().map(sent::get).toList();
    }

    private static boolean time(String value) {
        return value != null && TIME.matcher(value).matches();
    }

    static String json(List<Period> periods) {
        try {
            return JSON.writeValueAsString(periods);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    static List<Period> parse(String json) {
        if (json == null) return List.of();
        try {
            return new ArrayList<>(JSON.readValue(json, new TypeReference<List<Period>>() {}));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Texto curto para a auditoria, ex.: "1 06:00-12:00; 1 16:00-22:00". */
    static String text(List<Period> periods) {
        return String.join("; ", periods.stream().map(p -> p.weekday() + " " + p.start() + "-" + p.end()).toList());
    }
}
