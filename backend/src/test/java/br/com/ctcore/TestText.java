package br.com.ctcore;

/** Tira do texto os valores sorteados antes de uma comparação negativa: eles podem conter a isca por acaso (#413). */
public final class TestText {

    private TestText() {}

    public static String withoutRandom(String text) {
        return text
                .replaceAll("(?i)[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}", "")
                // data e hora ISO, também no formato do PostgreSQL (espaço no lugar do T)
                .replaceAll("\\d{4}-\\d{2}-\\d{2}[T ]\\d{2}:\\d{2}(:\\d{2}(\\.\\d+)?)?(Z|[+-]\\d{2}(:?\\d{2})?)?", "")
                // instante em decimal (segundos desde 1970 com fração)
                .replaceAll("\\b\\d{10}\\.\\d+\\b", "")
                // assinaturas e resumos
                .replaceAll("(?i)\\b[0-9a-f]{32,}\\b", "");
    }
}
