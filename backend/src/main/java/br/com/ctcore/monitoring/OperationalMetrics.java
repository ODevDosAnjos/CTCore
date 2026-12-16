package br.com.ctcore.monitoring;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import java.util.concurrent.atomic.AtomicLong;
import org.springframework.stereotype.Component;

/** D7: métricas de negócio lidas pelo monitoramento (#193). Valem 0 até a fila de e-mail (#19) e o webhook (#96) chamarem. */
@Component
public class OperationalMetrics {

    private final AtomicLong emailQueue = new AtomicLong();
    private final Counter webhookFailures;
    private final Counter emailFailures;
    private final MeterRegistry registry;

    public OperationalMetrics(MeterRegistry registry) {
        this.registry = registry;
        registry.gauge("ctcore.email.queue.pending", emailQueue);
        webhookFailures = registry.counter("ctcore.webhook.failures");
        emailFailures = registry.counter("ctcore.email.failures");
    }

    /** Informa quantos e-mails aguardam envio. */
    public void emailQueue(long pending) {
        emailQueue.set(pending);
    }

    /** Conta uma tentativa de envio de e-mail que falhou. */
    public void emailFailure() {
        emailFailures.increment();
    }

    /** Conta uma falha de entrega de webhook. */
    public void webhookFailed() {
        webhookFailures.increment();
    }

    /**
     * Respostas 5xx por hora desde a subida do servidor (painel da plataforma, #135). ponytail: sem série histórica e só desta instância; o
     * monitoramento de produção (#193) traz o resto. Antes de uma hora no ar, divide por uma hora, para não inflar o número.
     */
    public double errorsPerHour() {
        long errors = registry.find("http.server.requests").tag("outcome", "SERVER_ERROR").timers().stream().mapToLong(t -> t.count()).sum();
        double hours = Math.max(1.0, java.lang.management.ManagementFactory.getRuntimeMXBean().getUptime() / 3_600_000.0);
        return Math.round(errors / hours * 10.0) / 10.0;
    }
}
