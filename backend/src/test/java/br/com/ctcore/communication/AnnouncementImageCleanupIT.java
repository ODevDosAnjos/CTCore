package br.com.ctcore.communication;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.Role;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.storage.FileStorage;
import java.util.UUID;
import java.util.function.Supplier;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-COM-05 (issue 911): a limpeza apaga as imagens de comunicado guardadas, por organização. */
class AnnouncementImageCleanupIT extends AnnouncementBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;
    @Autowired FileStorage storage;

    private String file(Tenant t, String prefix) {
        String name = prefix + UUID.randomUUID() + ".png";
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            storage.put(name, new byte[] {1, 2, 3}, "image/png");
        }
        return name;
    }

    private boolean stored(Tenant t, String name) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            storage.get(name);
            return true;
        } catch (FileStorage.NotFound e) {
            return false;
        }
    }

    private long removed(Tenant t, String name) {
        return count("select count(*) from audit_log where organization_id = ? and action = 'announcement.image.removed' and actor_type = 'SYSTEM' and entity_id = ?", t.orgId(), name);
    }

    private AnnouncementImageCleanupJob job(OrganizationTransactions tx, FileStorage fs) {
        return new AnnouncementImageCleanupJob(tx, fs, audit, jdbc);
    }

    @Test
    @DisplayName("CA4: apaga os announcement-* das duas organizações, mantém os outros, audita um a um na organização dona e não repete")
    void removesImages() throws Exception {
        Tenant a = tenant(), b = tenant();
        String sent = file(a, "announcement-"), orphan = file(b, "announcement-"), other = file(a, "logo-");
        sentToUnit(a, account(a, Role.COORDINATOR), "Com imagem antiga", "2026-10-05T12:00:00Z");

        job(transactions, storage).runOnce();

        assertThat(stored(a, sent)).isFalse();
        assertThat(stored(b, orphan)).isFalse();
        assertThat(stored(a, other)).isTrue();
        assertThat(removed(a, sent)).isEqualTo(1);
        assertThat(removed(b, orphan)).isEqualTo(1);
        assertThat(removed(a, orphan) + removed(b, sent)).isZero();
        assertThat(job(transactions, storage).runOnce()).isZero();
        assertThat(removed(a, sent)).isEqualTo(1);
    }

    @Test
    @DisplayName("CA5: falha num arquivo ou numa organização não impede os demais e é tentada de novo, sem entrada de auditoria antes da hora")
    void failureRetries() throws Exception {
        Tenant a = tenant(), b = tenant();
        String fail = file(a, "announcement-"), ok = file(a, "announcement-"), blocked = file(b, "announcement-");
        FileStorage flaky = Mockito.mock(FileStorage.class);
        Mockito.when(flaky.list(Mockito.anyString())).thenAnswer(i -> storage.list(i.getArgument(0)));
        Mockito.doAnswer(i -> {
            if (fail.equals(i.getArgument(0))) throw new IllegalStateException("falha");
            storage.delete(i.getArgument(0));
            return null;
        }).when(flaky).delete(Mockito.anyString());
        OrganizationTransactions broken = Mockito.mock(OrganizationTransactions.class);
        Mockito.when(broken.execute(Mockito.<Supplier<Object>>any())).thenAnswer(i -> {
            if (b.orgId().equals(OrganizationContext.organizationId())) throw new IllegalStateException("falha");
            return transactions.execute(i.<Supplier<Object>>getArgument(0));
        });

        job(broken, flaky).runOnce();

        assertThat(stored(a, ok)).isFalse();
        assertThat(stored(a, fail)).isTrue();
        assertThat(stored(b, blocked)).isTrue();
        assertThat(removed(a, fail) + removed(b, blocked)).isZero();
        job(transactions, storage).runOnce();
        assertThat(stored(a, fail)).isFalse();
        assertThat(stored(b, blocked)).isFalse();
        assertThat(removed(a, fail)).isEqualTo(1);
    }
}
