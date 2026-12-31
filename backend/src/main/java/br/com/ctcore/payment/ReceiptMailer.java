package br.com.ctcore.payment;

import br.com.ctcore.mail.EmailContent;
import br.com.ctcore.mail.EmailService;
import br.com.ctcore.mail.EmailTemplate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.MessageSource;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RF-COB-04 (D2, D7), RF-PAG-06 (issue 102): manda o link do PDF ao pagador depois do commit, com valor, meio, data e hora no fuso da unidade, referência e
 * número, sem taxa (RN-COB-16); e o aviso de pagamento online recusado (RN-COM-11, issue 885). Falha do envio nunca desfaz o pagamento nem a recusa. Nem o
 * endereço nem o texto vão a log.
 */
@Component
class ReceiptMailer {
    private static final Logger LOG = LoggerFactory.getLogger(ReceiptMailer.class);
    private final EmailService email;
    private static final Locale PT_BR = Locale.forLanguageTag("pt-BR");
    private final JdbcClient jdbc;
    private final MessageSource messages;
    private final String baseUrl;

    ReceiptMailer(EmailService email, @Lazy JdbcClient jdbc, MessageSource messages, @Value("${ctcore.app.base-url}") String baseUrl) {
        this.email = email;
        this.messages = messages;
        this.jdbc = jdbc;
        this.baseUrl = baseUrl.replaceAll("/+$", "");
    }

    /**
     * SENT, NO_ADDRESS ou FAILED (mensagem guardada mas ainda não entregue: o {@code EmailRetryJob} tenta de novo). Os recibos do mesmo pagamento à mesma
     * pessoa vão num e-mail só (issue 1289).
     */
    String send(UUID organizationId, String to, List<String> codes) {
        if (to == null || !to.contains("@")) return "NO_ADDRESS";
        try {
            UUID id = codes.size() == 1
                    ? email.send(organizationId, to.strip(), EmailTemplate.PAYMENT_CONFIRMED, args(codes.get(0)))
                    : email.sendContent(organizationId, to.strip(), EmailTemplate.PAYMENT_CONFIRMED, subject(), list(codes));
            String status = email.status(organizationId, id);
            if (status.equals("SKIPPED")) return "NO_ADDRESS"; // RN-ALU-10 (D7): endereço "Com problema"
            return Set.of("PENDING", "FAILED").contains(status) ? "FAILED" : "SENT";
        } catch (RuntimeException e) {
            return "FAILED";
        }
    }

    /**
     * Issue 1279: o lote só grava os recibos na fila, na transação dele (desfez o pagamento, desfez o aviso), e o {@code EmailRetryJob} envia. Falso quando o
     * pagador não recebe: sem endereço, ou com o endereço "Com problema" (RN-ALU-10).
     */
    boolean queue(UUID organizationId, String to, List<String> codes) {
        if (to == null || !to.contains("@")) return false;
        if (codes.size() == 1) return email.queue(organizationId, to.strip(), EmailTemplate.PAYMENT_CONFIRMED, args(codes.get(0)));
        return email.queueContent(organizationId, to.strip(), EmailTemplate.PAYMENT_CONFIRMED, subject(), list(codes)).skipped() == null;
    }

    private String subject() {
        return text("subject");
    }

    /** O total pago e uma linha por recibo, cada uma com o link do PDF dela. */
    private EmailContent list(List<String> codes) {
        long total = 0;
        String method = null, when = null;
        List<EmailContent.Item> items = new java.util.ArrayList<>();
        for (String code : codes) {
            Object[] a = args(code);
            total += jdbc.sql("select amount_cents from receipt_pdf_data(:code)").param("code", code).query(Long.class).single();
            method = (String) a[4];
            when = (String) a[5];
            items.add(new EmailContent.Item(text("item", a[1], a[3], String.valueOf(a[2])), new EmailContent.Button(text("download"), (String) a[0])));
        }
        return new EmailContent(text("many", ReceiptPdf.money(total), method, when), items, null, null);
    }

    private String text(String part, Object... args) {
        return messages.getMessage("mail.payment-confirmed." + part, args.length == 0 ? null : args, PT_BR);
    }

    /** Mesmos dados e textos do PDF (receipt_pdf_data, V41): referência, número, valor, meio e data e hora no fuso da unidade. */
    private Object[] args(String code) {
        return jdbc.sql("select reference, number, amount_cents, method, paid_at, timezone from receipt_pdf_data(:code)").param("code", code)
                .query((rs, n) -> new Object[] {baseUrl + "/api/v1/public/receipts/" + code + "/pdf", rs.getString(1), rs.getInt(2), ReceiptPdf.money(rs.getLong(3)),
                    ReceiptPdf.method(rs.getString(4)), ReceiptPdf.when(rs.getObject(5, OffsetDateTime.class), rs.getString(6))}).single();
    }

    /**
     * RN-COM-11 (issue 885): "Pagamento não aprovado" com valor, meio e referências da tentativa; sem endereço, nada. {@code payLink}: o link de pagamento sem
     * login (issue 1290), quando a tentativa não veio de uma conta; nulo leva ao Financeiro do portal.
     */
    void refused(UUID organizationId, String to, String payLink, long amountCents, String method, String references) {
        if (to == null || !to.contains("@")) return;
        try {
            email.send(organizationId, to.strip(), EmailTemplate.PAYMENT_REFUSED, payLink != null ? payLink : baseUrl + "/portal/financeiro", ReceiptPdf.money(amountCents), ReceiptPdf.method(method),
                    references);
        } catch (RuntimeException e) {
            LOG.warn("payment refused email failed: {}", e.getClass().getSimpleName());
        }
    }
}
