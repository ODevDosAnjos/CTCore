package br.com.ctcore.imports;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class SpreadsheetsTest {
    private static byte[] utf8(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] csvWith(int data) {
        return utf8("Nome;CPF\r\n" + "Ana;1\r\n".repeat(data) + ";;\r\n\r\n");
    }

    /** O modelo com as linhas de dados repetidas, como o Excel o devolveria preenchido. */
    static byte[] xlsxWith(int data) throws IOException {
        String row = "<row><c t=\"inlineStr\"><is><t>x</t></is></c></row>";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipInputStream in = new ZipInputStream(new ByteArrayInputStream(Spreadsheets.xlsx(List.of("Nome")))); ZipOutputStream zip = new ZipOutputStream(out)) {
            for (ZipEntry e; (e = in.getNextEntry()) != null;) {
                String xml = new String(in.readAllBytes(), StandardCharsets.UTF_8);
                zip.putNextEntry(new ZipEntry(e.getName()));
                zip.write(utf8(xml.replace("</sheetData>", row.repeat(data) + "<row><c s=\"1\"/></row></sheetData>")));
            }
        }
        return out.toByteArray();
    }

    @Test
    @DisplayName("CA3: CSV com BOM, ';' e o cabeçalho; XLSX legível com o mesmo cabeçalho escapado")
    void templates() throws IOException {
        for (ImportType type : ImportType.values()) {
            assertThat(new String(Spreadsheets.csv(type.columns()), StandardCharsets.UTF_8)).isEqualTo("\uFEFF" + String.join(";", type.columns()) + "\r\n");
            try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(Spreadsheets.xlsx(type.columns())))) {
                for (ZipEntry e; (e = zip.getNextEntry()) != null;) {
                    if (e.getName().equals("xl/worksheets/sheet1.xml")) {
                        String xml = new String(zip.readAllBytes(), StandardCharsets.UTF_8);
                        type.columns().forEach(c -> assertThat(xml).contains("<t>" + c + "</t>"));
                    }
                }
            }
        }
        assertThat(new String(Spreadsheets.xlsx(List.of("a<&")), StandardCharsets.ISO_8859_1)).startsWith("PK");
    }

    @Test
    @DisplayName("#1198 CA12: os modelos não pedem o que o sistema gera (nome da turma e do plano) nem o dia de vencimento, que é o da unidade")
    void columns() {
        assertThat(ImportType.STUDENTS.columns()).hasSize(22).doesNotContain("Dia de vencimento").contains("Turma", "Plano");
        assertThat(ImportType.CLASSES.columns()).containsExactly("Modalidade", "Faixa etária", "Estilo", "Nível ou público", "Dias e horários",
                "Professor");
        assertThat(ImportType.PLANS.columns()).containsExactly("Modalidade", "Faixa etária", "Valor", "Frequência");
    }

    @Test
    @DisplayName("#1198 CA15: o CSV que termina a linha só com CR conta as linhas; CRLF não conta em dobro e a quebra entre aspas não conta")
    void carriageReturnOnly() {
        assertThat(Spreadsheets.read(utf8("Nome;CPF\rA;1\rB;2\r")).dataRows()).isEqualTo(2);
        assertThat(Spreadsheets.read(utf8("Nome;CPF\rA;1\rB;2")).dataRows()).isEqualTo(2);
        assertThat(Spreadsheets.read(utf8("Nome;CPF\r\nA;1\r\nB;2\r\n")).dataRows()).isEqualTo(2);
        assertThat(Spreadsheets.read(utf8("Nome;CPF\r\"A\rB\";1\r")).dataRows()).isEqualTo(1);
        assertThatThrownBy(() -> Spreadsheets.read(utf8("Nome;CPF\r;;\r"))).hasMessage("o arquivo não tem linhas de dados");
    }

    @Test
    @DisplayName("CA4: conta só linhas de dados preenchidas; 5.000 passam e 5.001 não")
    void limits() throws IOException {
        assertThat(Spreadsheets.read(csvWith(5000)).dataRows()).isEqualTo(5000);
        assertThat(Spreadsheets.read(xlsxWith(5000)).dataRows()).isEqualTo(5000);
        assertThat(Spreadsheets.read(utf8("Nome\n\"linha\nquebrada\"\nsem fim de linha")).dataRows()).isEqualTo(2);
        assertThat(Spreadsheets.read("Nome\nJoão\n".getBytes(StandardCharsets.ISO_8859_1)).extension()).isEqualTo("csv");
        assertThatThrownBy(() -> Spreadsheets.read(csvWith(5001))).hasMessage("mais de 5.000 linhas de dados");
        assertThatThrownBy(() -> Spreadsheets.read(xlsxWith(5001))).hasMessage("mais de 5.000 linhas de dados");
    }

    @Test
    @DisplayName("CA4: outro formato, corrompido ou sem linha de dados é recusado")
    void refused() {
        for (byte[] bad : List.of(utf8("%PDF-1.7\nx\ny"), new byte[] {'a', 0, '\n', 'b'}, new byte[] {'P', 'K', 3, 4, 9, 9, 9}, utf8("Nome\n\"aberta\n"))) {
            assertThatThrownBy(() -> Spreadsheets.read(bad)).isInstanceOf(Spreadsheets.Invalid.class);
        }
        assertThatThrownBy(() -> Spreadsheets.read(utf8("Nome;CPF\r\n;;\r\n"))).hasMessage("o arquivo não tem linhas de dados");
        assertThatThrownBy(() -> Spreadsheets.read(Spreadsheets.xlsx(List.of("Nome")))).hasMessage("o arquivo não tem linhas de dados");
    }
}
