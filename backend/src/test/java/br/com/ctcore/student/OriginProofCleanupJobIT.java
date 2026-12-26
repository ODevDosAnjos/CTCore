package br.com.ctcore.student;

import static org.assertj.core.api.Assertions.assertThat;

import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.ScopedAudit;
import br.com.ctcore.isolation.OrganizationContext;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.OrganizationBase;
import br.com.ctcore.storage.FileStorage;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** RN-LGP-13: comprovante de graduação de origem sem uso sai do armazenamento depois de 24 h. */
class OriginProofCleanupJobIT extends OrganizationBase {
    @Autowired JdbcClient jdbc;
    @Autowired OrganizationTransactions transactions;
    @Autowired AuditService audit;
    @Autowired FileStorage storage;

    final ListAppender<ILoggingEvent> logs = new ListAppender<>();

    @BeforeEach
    void capture() {
        logs.start();
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).addAppender(logs);
    }

    @AfterEach
    void release() {
        ((Logger) LoggerFactory.getLogger(Logger.ROOT_LOGGER_NAME)).detachAppender(logs);
    }

    private static String newProof() {
        return "origin-proof-new-" + UUID.randomUUID() + ".pdf";
    }

    private void put(Tenant t, String name) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            storage.put(name, new byte[] {1, 2, 3}, "application/pdf");
        }
    }

    private boolean stored(Tenant t, String name) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            return storage.list(name).contains(name);
        }
    }

    /** A data do arquivo é a do armazenamento: o relógio parte dela, nunca da hora da JVM. */
    private Instant modifiedAt(Tenant t, String name) {
        try (var ignored = OrganizationContext.open(ScopedAudit.system(t.orgId()))) {
            return storage.listDated(name).get(0).modifiedAt();
        }
    }

    private int run(FileStorage fs, Instant now) {
        return new OriginProofCleanupJob(transactions, fs, audit, jdbc, Clock.fixed(now, ZoneOffset.UTC)).runOnce();
    }

    private Instant after(Tenant t, String name, int hours) {
        return modifiedAt(t, name).plus(Duration.ofHours(hours));
    }

    private int audited(Tenant t) {
        return adminJdbc().queryForObject("select count(*) from audit_log where organization_id = ? and action = 'student.origin_proof_purged'", Integer.class, t.orgId());
    }

    private String auditedData(Tenant t) {
        return adminJdbc().queryForObject("select after_data::text from audit_log where organization_id = ? and action = 'student.origin_proof_purged'", String.class, t.orgId());
    }

    private void graduation(Tenant t, String proof) {
        UUID student = UUID.randomUUID(), level = UUID.randomUUID(), author = UUID.randomUUID();
        UUID modality = EnrollmentFixtures.modality(adminJdbc(), t.orgId(), 0);
        adminJdbc().update("insert into student (id, organization_id, registered_unit_id, name, name_key, birth_date, email, postal_code, street, number, district, city, state) "
                + "values (?, ?, ?, 'Ana', 'ana', '1990-01-01', 'ana@aluno.example', '01001000', 'Rua', '1', 'Centro', 'Cidade', 'SP')", student, t.orgId(), t.unitId());
        adminJdbc().update("insert into graduation_level (id, organization_id, modality_id, position, name, color, max_degree, min_age, max_age, kids) "
                + "values (?, ?, ?, 0, 'Branca', '#112233', 4, 16, null, false)", level, t.orgId(), modality);
        adminJdbc().update("insert into account (id, email, name, status) values (?, ?, 'Coordenadora Sintética', 'ACTIVE')", author, author + "@example.com");
        adminJdbc().update("insert into student_graduation (id, organization_id, student_id, modality_id, level_id, degree, origin, proof_file, has_proof, registered_by_account_id) "
                + "values (?, ?, ?, ?, ?, 0, true, ?, true, ?)", UUID.randomUUID(), t.orgId(), student, modality, level, proof, author);
    }

    @Test
    @DisplayName("CA1, CA5: saem os sem uso há 25 h, com uma auditoria de sistema sem o nome; a rodada seguinte não apaga nem grava")
    void removesUnused() {
        var t = tenant();
        String fresh = newProof(), ofStudent = "origin-proof-" + UUID.randomUUID() + "-" + UUID.randomUUID() + ".png";
        put(t, fresh);
        put(t, ofStudent);
        Instant now = after(t, ofStudent, 25);
        assertThat(run(storage, now)).isEqualTo(2);
        assertThat(stored(t, fresh)).isFalse();
        assertThat(stored(t, ofStudent)).isFalse();
        assertThat(run(storage, now)).isZero();
        assertThat(audited(t)).isEqualTo(1);
        assertThat(auditedData(t)).contains("\"count\": 2").doesNotContain("origin-proof-");
        assertThat(adminJdbc().queryForObject("select actor_type from audit_log where organization_id = ? and action = 'student.origin_proof_purged'", String.class, t.orgId()))
                .isEqualTo("SYSTEM");
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("origin-proof-"));
    }

    @Test
    @DisplayName("CA2: fica o de 23 h e o arquivo de outro prefixo")
    void keepsRecentAndOtherFiles() {
        var t = tenant();
        String recent = newProof();
        put(t, recent);
        assertThat(run(storage, after(t, recent, 23))).isZero();
        assertThat(stored(t, recent)).isTrue();
        assertThat(audited(t)).isZero();

        String other = "logo-" + UUID.randomUUID() + ".png";
        put(t, other);
        assertThat(run(storage, after(t, other, 25))).isEqualTo(1);
        assertThat(stored(t, other)).isTrue();
    }

    @Test
    @DisplayName("CA3, CA4: fica o referenciado por graduação e o citado em rascunho; sem o rascunho, sai")
    void keepsUsed() {
        var t = tenant();
        String graduated = newProof(), drafted = newProof();
        put(t, graduated);
        put(t, drafted);
        graduation(t, graduated);
        UUID author = adminJdbc().queryForObject("select registered_by_account_id from student_graduation where organization_id = ?", UUID.class, t.orgId());
        adminJdbc().update("insert into enrollment_draft (organization_id, cpf, step, data, updated_at, updated_by) values (?, '52998224725', 'SUMMARY', ?::jsonb, now(), ?)",
                t.orgId(), "{\"modalities\":[{\"origin\":{\"proofKey\":\"" + drafted + "\"}}]}", author);
        Instant now = after(t, drafted, 25);
        assertThat(run(storage, now)).isZero();
        assertThat(stored(t, graduated)).isTrue();
        assertThat(stored(t, drafted)).isTrue();

        adminJdbc().update("delete from enrollment_draft where organization_id = ?", t.orgId());
        assertThat(run(storage, now)).isEqualTo(1);
        assertThat(stored(t, drafted)).isFalse();
        assertThat(stored(t, graduated)).isTrue();
    }

    @Test
    @DisplayName("CA6: a referência de uma organização não protege o arquivo de mesmo nome na outra")
    void isolatedByOrganization() {
        var a = tenant();
        var b = tenant();
        String name = newProof();
        put(a, name);
        put(b, name);
        graduation(a, name);
        assertThat(run(storage, after(b, name, 25))).isEqualTo(1);
        assertThat(stored(a, name)).isTrue();
        assertThat(stored(b, name)).isFalse();
        assertThat(audited(a)).isZero();
        assertThat(auditedData(b)).contains("\"count\": 1");
    }

    @Test
    @DisplayName("CA7: falha em um arquivo não impede os demais e repete depois; o que já sumiu conta como apagado")
    void failureRetries() {
        var t = tenant();
        String ok = newProof(), failing = newProof(), gone = newProof();
        put(t, ok);
        put(t, failing);
        put(t, gone);
        FileStorage flaky = Mockito.mock(FileStorage.class);
        Mockito.when(flaky.listDated(Mockito.anyString())).thenAnswer(i -> storage.listDated(i.getArgument(0)));
        Mockito.doAnswer(i -> {
            String name = i.getArgument(0);
            if (name.equals(failing)) throw new IllegalStateException("falha " + name);
            if (name.equals(gone)) throw new FileStorage.NotFound(name);
            storage.delete(name);
            return null;
        }).when(flaky).delete(Mockito.anyString());
        Instant now = after(t, gone, 25);
        assertThat(run(flaky, now)).isEqualTo(2);
        assertThat(stored(t, ok)).isFalse();
        assertThat(stored(t, failing)).isTrue();
        assertThat(logs.list).anySatisfy(e -> assertThat(e.getFormattedMessage()).contains("origin proof cleanup failed").contains("cause=IllegalStateException"));
        assertThat(logs.list).noneMatch(e -> e.getFormattedMessage().contains("origin-proof-") || e.getThrowableProxy() != null);
        // "gone" continua no armazenamento real (o NotFound foi simulado) e sai com o que falhou.
        assertThat(run(storage, now)).isEqualTo(2);
        assertThat(stored(t, failing)).isFalse();
    }
}
