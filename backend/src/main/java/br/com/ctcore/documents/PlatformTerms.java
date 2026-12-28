package br.com.ctcore.documents;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.identity.Role;
import br.com.ctcore.isolation.OrganizationTransactions;
import java.time.Clock;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-PNL-07 (D5): versão nova dos Termos ou do contrato pede novo aceite do Coordenador. A versão 1 nunca fica pendente. */
@Service
public class PlatformTerms {
    private static final List<PlatformDocuments.Kind> ACCEPTED_KINDS = List.of(PlatformDocuments.Kind.TERMS, PlatformDocuments.Kind.DPA);

    public record Pending(PlatformDocuments.Kind kind, int version, String body) {}

    public record View(List<Pending> items) {}

    public record Input(Map<String, Integer> accepted) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final PlatformDocuments documents;
    private final AuditService audit;
    private final Clock clock;

    public PlatformTerms(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, PlatformDocuments documents, AuditService audit, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.documents = documents;
        this.audit = audit;
        this.clock = clock;
    }

    /** O que esta conta ainda precisa aceitar; vazio para quem não é Coordenador. */
    public List<Pending> pending(AccountPrincipal who) {
        // RN-PNL-02: the support is not the Coordinator and accepts nothing (D8).
        if (who == null || who.support() || who.role() != Role.COORDINATOR || who.organizationId() == null) return List.of();
        List<PlatformDocuments.Document> newer = ACCEPTED_KINDS.stream().map(documents::current).filter(d -> required(d.kind()) > 1).toList();
        if (newer.isEmpty()) return List.of();
        return transactions.provision(who.organizationId(), () -> newer.stream().filter(d -> !accepted(who, d))
                .map(d -> new Pending(d.kind(), d.version(), d.body())).toList());
    }

    /** A última versão que pede aceite; uma versão de migração pode entrar sem pedir (issue 133, D7). A versão 1 nunca pede. */
    private int required(PlatformDocuments.Kind kind) {
        return jdbc.sql("select coalesce(max(version), 1) from platform_document where kind = :k and requires_acceptance").param("k", kind.name())
                .query(Integer.class).single();
    }

    /** Aceite desta conta, ou o do cadastro da organização (RF-CAD-03), da versão que pede aceite ou de uma posterior. */
    private boolean accepted(AccountPrincipal who, PlatformDocuments.Document d) {
        return jdbc.sql("select exists (select 1 from platform_document_acceptance where organization_id = :org and account_id = :a and kind = :k and version >= :v) "
                + "or exists (select 1 from signup_acceptance sa join signup s on s.id = sa.signup_id where s.organization_id = :org and sa.kind = :k and sa.version >= :v)")
                .param("org", who.organizationId()).param("a", who.accountId()).param("k", d.kind().name()).param("v", required(d.kind()))
                .query(Boolean.class).single();
    }

    View view(AccountPrincipal who) {
        requireCoordinator(who);
        return new View(pending(who));
    }

    /** Todos os pendentes, na versão atual, ou nada é gravado. */
    View accept(AccountPrincipal who, Input in, String ip) {
        requireCoordinator(who);
        return transactions.provision(who.organizationId(), () -> {
            List<Pending> pending = pending(who);
            Map<String, Integer> accepted = in == null || in.accepted() == null ? Map.of() : in.accepted();
            var missing = new ArrayList<ApiError.Field>();
            for (Pending p : pending) if (accepted.get(p.kind().name()) == null) missing.add(new ApiError.Field("accepted." + p.kind(), "obrigatório"));
            if (!missing.isEmpty()) throw new ApiStatusException(ErrorCode.VALIDATION_ERROR, missing);
            // Uma versão enviada que já não é a atual (de um documento pendente ou não) é uma tela desatualizada.
            accepted.forEach((kind, version) -> {
                PlatformDocuments.Kind k = PlatformDocuments.Kind.parse(kind);
                if (!ACCEPTED_KINDS.contains(k) || version == null || version != documents.current(k).version()) {
                    throw new ApiStatusException(ErrorCode.TERMS_VERSION_CONFLICT);
                }
            });
            for (Pending p : pending) {
                jdbc.sql("insert into platform_document_acceptance (organization_id, account_id, kind, version, accepted_at, ip) "
                        + "values (:org, :a, :k, :v, :at, :ip) on conflict (organization_id, account_id, kind, version) do nothing")
                        .param("org", who.organizationId()).param("a", who.accountId()).param("k", p.kind().name()).param("v", p.version())
                        .param("at", OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC)).param("ip", ip).update();
                audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), "platform-document.accepted",
                        "platform_document", p.kind().name() + ":" + p.version(), null, null, Map.of("kind", p.kind().name(), "version", p.version()), null, ip));
            }
            return new View(pending(who));
        });
    }

    private static void requireCoordinator(AccountPrincipal who) {
        if (who == null || who.role() != Role.COORDINATOR || who.organizationId() == null) throw new AccessDeniedException("Permission denied");
    }
}
