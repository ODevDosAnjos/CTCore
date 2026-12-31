package br.com.ctcore.deactivation;

import br.com.ctcore.features.AcademyFunction;
import br.com.ctcore.features.FunctionHooks;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RN-INA-13 (#1277): a função "Pausa de aluno". Desligar não muda nenhum aluno: os pausados voltam na data (D1), e a janela mostra quem são.
 */
@Component
public class PauseFunction implements FunctionHooks {
    private final JdbcClient jdbc;

    public PauseFunction(@Lazy JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public AcademyFunction function() {
        return AcademyFunction.PAUSE;
    }

    @Override
    public List<Group> pending(UUID organizationId) {
        List<Item> items = jdbc.sql("select s.id, s.name, min(ep.returns_on) from enrollment_pause ep "
                + "join student s on s.organization_id = ep.organization_id and s.id = ep.student_id "
                + "where ep.organization_id = :org and ep.ended_on is null group by s.id, s.name, s.name_key order by 3, s.name_key, s.id")
                .param("org", organizationId)
                .query((rs, n) -> new Item(rs.getObject(1, UUID.class), rs.getString(2), rs.getObject(3, LocalDate.class), null)).list();
        return items.isEmpty() ? List.of() : List.of(new Group("PAUSED_STUDENTS", items.size(), null, items));
    }
}
