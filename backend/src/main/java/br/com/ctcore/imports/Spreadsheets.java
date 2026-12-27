package br.com.ctcore.imports;

import br.com.ctcore.storage.FileKind;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import java.util.zip.ZipOutputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;

/** RN-IMP-01: modelos em CSV e XLSX e contagem das linhas do arquivo enviado, só com o JDK. */
final class Spreadsheets {
    static final int MAX_DATA_ROWS = 5000;
    /** Teto do que se descompacta de um XLSX: 5.000 linhas de 22 colunas ficam muito abaixo disso (zip bomb). */
    static final int MAX_UNZIPPED = 50 * 1024 * 1024;

    /** Arquivo que não é CSV nem XLSX legível; a mensagem é o motivo mostrado a quem enviou. */
    static final class Invalid extends RuntimeException {
        Invalid(String message) {
            super(message);
        }
    }

    record Read(String extension, String contentType, int dataRows) {}

    static final String XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

    private Spreadsheets() {}

    static byte[] csv(List<String> header) {
        return ("\uFEFF" + String.join(";", header) + "\r\n").getBytes(StandardCharsets.UTF_8);
    }

    static byte[] xlsx(List<String> header) {
        StringBuilder row = new StringBuilder();
        for (String h : header) row.append("<c t=\"inlineStr\"><is><t>").append(h.replace("&", "&amp;").replace("<", "&lt;")).append("</t></is></c>");
        String rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
        String ooxml = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            put(zip, "[Content_Types].xml", "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
                    + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
                    + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
                    + "<Override PartName=\"/xl/workbook.xml\" ContentType=\"" + ooxml + "sheet.main+xml\"/>"
                    + "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"" + ooxml + "worksheet+xml\"/></Types>");
            put(zip, "_rels/.rels", "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                    + "<Relationship Id=\"rId1\" Type=\"" + rel + "/officeDocument\" Target=\"xl/workbook.xml\"/></Relationships>");
            put(zip, "xl/workbook.xml", "<workbook xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\" xmlns:r=\"" + rel + "\">"
                    + "<sheets><sheet name=\"Modelo\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            put(zip, "xl/_rels/workbook.xml.rels", "<Relationships xmlns=\"http://schemas.openxmlformats.org/package/2006/relationships\">"
                    + "<Relationship Id=\"rId1\" Type=\"" + rel + "/worksheet\" Target=\"worksheets/sheet1.xml\"/></Relationships>");
            put(zip, "xl/worksheets/sheet1.xml", "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetData><row>"
                    + row + "</row></sheetData></worksheet>");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }

    private static void put(ZipOutputStream zip, String name, String xml) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(("<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>" + xml).getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    /** O tipo sai do conteúdo, nunca do nome. A primeira linha não vazia é o cabeçalho. */
    static Read read(byte[] content) {
        boolean zip = content.length > 4 && content[0] == 'P' && content[1] == 'K' && content[2] == 3 && content[3] == 4;
        int rows = zip ? xlsxRows(content) : csvRows(content);
        int data = Math.max(0, rows - 1);
        if (data == 0) throw new Invalid("o arquivo não tem linhas de dados");
        if (data > MAX_DATA_ROWS) throw new Invalid("mais de 5.000 linhas de dados");
        return zip ? new Read("xlsx", XLSX_TYPE, data) : new Read("csv", "text/csv", data);
    }

    private static Invalid format() {
        return new Invalid("envie um arquivo XLSX ou CSV");
    }

    private static int csvRows(byte[] content) {
        if (FileKind.of(content) != null) throw format();
        String text;
        try {
            text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(content)).toString();
        } catch (CharacterCodingException e) {
            text = new String(content, StandardCharsets.ISO_8859_1); // o Excel em português grava CSV em ANSI
        }
        int rows = 0;
        boolean quoted = false, filled = false;
        for (int i = text.startsWith("\uFEFF") ? 1 : 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c < ' ' && c != '\t' && c != '\r' && c != '\n') throw format();
            if (c == '"') {
                quoted = !quoted;
            } else if ((c == '\n' || c == '\r') && !quoted) { // no CRLF, o LF encontra a linha já contada
                if (filled) rows++;
                filled = false;
            } else if (c != ';' && c != ',' && !Character.isWhitespace(c)) {
                filled = true;
            }
        }
        if (quoted) throw new Invalid("arquivo CSV corrompido");
        return filled ? rows + 1 : rows;
    }

    private static int xlsxRows(byte[] content) {
        Map<String, byte[]> parts = new HashMap<>();
        int left = MAX_UNZIPPED;
        try (ZipInputStream zip = new ZipInputStream(new ByteArrayInputStream(content))) {
            for (ZipEntry e; (e = zip.getNextEntry()) != null;) {
                String name = e.getName();
                if (!name.equals("xl/workbook.xml") && !name.equals("xl/_rels/workbook.xml.rels") && !name.startsWith("xl/worksheets/")) continue;
                byte[] bytes = zip.readNBytes(left + 1);
                if (bytes.length > left) throw new Invalid("planilha grande demais");
                left -= bytes.length;
                parts.put(name, bytes);
            }
            String sheet = firstSheet(parts);
            return nonEmptyRows(parts.get(sheet));
        } catch (IOException | XMLStreamException | IllegalArgumentException e) {
            throw format();
        }
    }

    private static XMLStreamReader xml(byte[] bytes) throws XMLStreamException {
        if (bytes == null) throw format();
        XMLInputFactory factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        return factory.createXMLStreamReader(new ByteArrayInputStream(bytes));
    }

    /** O arquivo da primeira aba, na ordem da pasta de trabalho. */
    private static String firstSheet(Map<String, byte[]> parts) throws XMLStreamException {
        String id = null;
        XMLStreamReader book = xml(parts.get("xl/workbook.xml"));
        while (id == null && book.hasNext()) {
            if (book.next() == XMLStreamConstants.START_ELEMENT && book.getLocalName().equals("sheet")) {
                id = book.getAttributeValue("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
            }
        }
        XMLStreamReader rels = xml(parts.get("xl/_rels/workbook.xml.rels"));
        while (rels.hasNext()) {
            if (rels.next() == XMLStreamConstants.START_ELEMENT && rels.getLocalName().equals("Relationship") && id != null && id.equals(rels.getAttributeValue(null, "Id"))) {
                String target = rels.getAttributeValue(null, "Target");
                return target.startsWith("/") ? target.substring(1) : "xl/" + target;
            }
        }
        throw format();
    }

    /** Linha com ao menos uma célula preenchida; linha só formatada não conta. */
    private static int nonEmptyRows(byte[] sheet) throws XMLStreamException {
        XMLStreamReader r = xml(sheet);
        int rows = 0;
        boolean filled = false;
        while (r.hasNext()) {
            int event = r.next();
            if (event == XMLStreamConstants.START_ELEMENT) {
                String tag = r.getLocalName();
                if (tag.equals("row")) filled = false;
                else if (tag.equals("v") || tag.equals("t")) filled |= !r.getElementText().isBlank();
            } else if (event == XMLStreamConstants.END_ELEMENT && r.getLocalName().equals("row") && filled) {
                rows++;
            }
        }
        return rows;
    }
}
