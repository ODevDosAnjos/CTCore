package br.com.ctcore.api;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.fasterxml.jackson.databind.exc.InvalidFormatException;
import com.fasterxml.jackson.datatype.jsr310.deser.InstantDeserializer;
import com.fasterxml.jackson.datatype.jsr310.deser.LocalDateDeserializer;
import java.io.IOException;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import org.springframework.boot.jackson.JsonComponent;

/** #1196: a data que chega em campo tipado do JSON é lida como sempre e só depois confere o intervalo de {@link Dates}. */
@JsonComponent
public class DatesJson {

    /** Data bem escrita, fora do intervalo aceito; o caminho do campo vem na própria exceção. */
    public static class DateOutOfRange extends InvalidFormatException {
        DateOutOfRange(JsonParser parser, Object value, Class<?> type) {
            super(parser, "Date out of range", value, type);
        }
    }

    public static class Day extends JsonDeserializer<LocalDate> {
        @Override
        public LocalDate deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            LocalDate date = LocalDateDeserializer.INSTANCE.deserialize(parser, context);
            if (date != null && !Dates.accepts(date)) throw new DateOutOfRange(parser, date, LocalDate.class);
            return date;
        }
    }

    public static class DayAndTime extends JsonDeserializer<OffsetDateTime> {
        @Override
        public OffsetDateTime deserialize(JsonParser parser, DeserializationContext context) throws IOException {
            OffsetDateTime at = InstantDeserializer.OFFSET_DATE_TIME.deserialize(parser, context);
            if (at != null && !Dates.accepts(at.toLocalDate())) throw new DateOutOfRange(parser, at, OffsetDateTime.class);
            return at;
        }
    }
}
