package br.com.ctcore.platform;

import java.util.Set;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/** RF-PNL-01 (R11): grava um evento do funil de vendas, só o tipo e o instante (nenhum dado pessoal). Chamado pela demonstração (#170) e pelo site (#146). */
@Service
public class FunnelEvents {
    public static final String DEMO_OPENED = "DEMO_OPENED";
    public static final String SIGNUP_CLICKED = "SIGNUP_CLICKED";
    private static final Set<String> KINDS = Set.of(DEMO_OPENED, SIGNUP_CLICKED);

    private final JdbcClient jdbc;

    public FunnelEvents(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Tipo fora de {@code DEMO_OPENED} e {@code SIGNUP_CLICKED} é recusado. */
    public void record(String kind) {
        if (!KINDS.contains(kind)) {
            throw new IllegalArgumentException("Unknown funnel event: " + kind);
        }
        jdbc.sql("insert into funnel_event (kind) values (:k)").param("k", kind).update();
    }
}
