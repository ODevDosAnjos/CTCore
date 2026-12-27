package br.com.ctcore.mail;

import java.util.List;

/** RN-COM-12: os textos da plataforma ({@code text.<CHAVE>.*} em messages.properties) e os campos automáticos que cada um usa. Iguais para todas as organizações. */
public enum TextModel {
    WELCOME(List.of("nome", "unidade")),
    ANNOUNCEMENT_CANCELED_CLASS(List.of("unidade", "turma", "data", "horario")),
    ANNOUNCEMENT_TEACHER_CHANGE(List.of("unidade", "turma", "data")),
    ANNOUNCEMENT_SCHEDULE_CHANGE(List.of("unidade", "turma", "data", "horario")),
    ANNOUNCEMENT_NO_CLASS_DAY(List.of("unidade", "periodo", "motivo")),
    ANNOUNCEMENT_GENERAL(List.of("unidade"));

    public final List<String> fields;

    TextModel(List<String> fields) {
        this.fields = fields;
    }
}
