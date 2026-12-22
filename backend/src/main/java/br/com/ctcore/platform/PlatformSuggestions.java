package br.com.ctcore.platform;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.api.page.PageResponse;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.PlatformStaff;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.suggestion.Suggestions;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * RF-PNL-13 (issue 800): as sugestões de todas as organizações para a equipe (Dono e Suporte) e a troca de situação. Mostra a organização, nunca a pessoa (RN-PNL-01);
 * o texto não vai para a auditoria.
 */
@Service
public class PlatformSuggestions {
    public record Row(UUID id, UUID organizationId, String organizationName, String area, String text, String status, OffsetDateTime createdAt) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformStaff staff;
    private final AuditService audit;

    public PlatformSuggestions(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformStaff staff, AuditService audit) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.staff = staff;
        this.audit = audit;
    }

    public PageResponse<Row> list(AccountPrincipal who, String status, String area, PageRequest page) {
        staff.require(who);
        if (status != null && !Suggestions.STATUSES.contains(status)) throw new ApiValidationException("status", "valor inválido");
        if (area != null && !Suggestions.isArea(area)) throw new ApiValidationException("area", "valor inválido");
        List<Long> total = new ArrayList<>();
        List<Row> items = jdbc.sql("select * from platform_suggestion_rows(cast(:status as text), cast(:area as text), :size, :offset)").param("status", status).param("area", area).param("size", page.size())
                .param("offset", page.offset()).query((rs, n) -> {
                    total.add(rs.getLong("total"));
                    return new Row(rs.getObject("id", UUID.class), rs.getObject("organization_id", UUID.class), rs.getString("organization_name"), rs.getString("area"),
                            rs.getString("body"), rs.getString("status"), rs.getObject("created_at", OffsetDateTime.class));
                }).list();
        // Página além do fim: nenhuma linha, então o total vem de uma contagem.
        long all = total.isEmpty() ? jdbc.sql("select count(*) from suggestion where (cast(:status as text) is null or status = cast(:status as text)) and (cast(:area as text) is null or area = cast(:area as text))")
                .param("status", status).param("area", area).query(Long.class).single() : total.get(0);
        return PageResponse.of(items, page, all);
    }

    public void changeStatus(AccountPrincipal who, UUID id, String status) {
        staff.require(who);
        if (status == null || !Suggestions.STATUSES.contains(status)) throw new ApiValidationException("status", "valor inválido");
        transactions.provision(null, () -> {
            String was = jdbc.sql("select status from suggestion where id = :id for update").param("id", id).query(String.class).optional()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            if (was.equals(status)) return null;
            jdbc.sql("update suggestion set status = :s, updated_at = now() where id = :id").param("s", status).param("id", id).update();
            audit.record(new AuditEntry(staff.actor(who), "suggestion.status_changed", "suggestion", id.toString(), null, Map.of("status", was), Map.of("status", status), null, null));
            return null;
        });
    }
}
