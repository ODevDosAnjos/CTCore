package br.com.ctcore.imports;

import br.com.ctcore.api.error.ApiError;
import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.api.page.PageRequest;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.permission.Access;
import br.com.ctcore.permission.Permission;
import br.com.ctcore.permission.Permissions;
import br.com.ctcore.storage.FileStorage;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/** RF-IMP-01, RN-IMP-01/10/11/12: arquivo enviado, lotes e desfazer, sempre de uma unidade. */
@Service
public class Imports {
    private static final Logger LOG = LoggerFactory.getLogger(Imports.class);

    public record Upload(UUID id, int rows) {}

    public record Batch(UUID id, ImportType type, Instant createdAt, String createdBy, int totalRows, int importedRows, int errorRows, Instant undoneAt,
            String undoneBy, boolean undoable, String blockedReason) {}

    public record Latest(ImportType type, Instant createdAt, int importedRows) {}

    public record Batches(List<Batch> items, int page, int size, long total, List<Latest> latest) {}

    private record Locked(UUID unitId, ImportType type, boolean undone, int importedRows) {}

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final Permissions permissions;
    private final AuditService audit;
    private final FileStorage storage;
    private final Clock clock;

    public Imports(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, Permissions permissions, AuditService audit, FileStorage storage, Clock clock) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.permissions = permissions;
        this.audit = audit;
        this.storage = storage;
        this.clock = clock;
    }

    public void require(AccountPrincipal who, UUID unitId) {
        permissions.require(who, Permission.IMPORT, unitId);
    }

    /** O arquivo aceito fica guardado para a issue 153 e é apagado pela ImportFileRetentionJob. O nome original não é guardado. */
    public Upload upload(AccountPrincipal who, UUID unitId, ImportType type, byte[] content, String ip) {
        require(who, unitId);
        if (content.length > FileStorage.MAX_BYTES) throw refused("arquivo acima de 5 MB");
        if (content.length == 0) throw refused("o arquivo não tem linhas de dados");
        Spreadsheets.Read read;
        try {
            read = Spreadsheets.read(content);
        } catch (Spreadsheets.Invalid e) {
            throw refused(e.getMessage());
        }
        UUID id = UUID.randomUUID();
        String name = "import-" + id + "." + read.extension();
        storage.put(name, content, read.contentType());
        try {
            transactions.execute(() -> {
                jdbc.sql("insert into import_file (id, organization_id, unit_id, storage_name, created_at) values (:id, :org, :u, :name, :at)")
                        .param("id", id).param("org", who.organizationId()).param("u", unitId).param("name", name).param("at", now()).update();
                record(who, "import_file.uploaded", "import_file", id, unitId, Map.of("type", type.name(), "rows", read.dataRows()), ip);
                return null;
            });
        } catch (RuntimeException e) {
            try {
                storage.delete(name);
            } catch (RuntimeException cleanup) {
                LOG.warn("Could not delete rejected import file: {}", cleanup.getClass().getSimpleName());
            }
            throw e;
        }
        return new Upload(id, read.dataRows());
    }

    public Batches batches(AccountPrincipal who, UUID unitId, PageRequest page) {
        require(who, unitId);
        UUID org = who.organizationId();
        return transactions.execute(() -> {
            long total = jdbc.sql("select count(*) from import_batch where organization_id = :org and unit_id = :u").param("org", org).param("u", unitId)
                    .query(Long.class).single();
            // ponytail: o motivo de bloqueio é calculado por lote da página (25); se pesar, calcular em uma consulta só.
            List<Batch> items = jdbc.sql("select b.id, b.type, b.created_at, a.name, b.total_rows, b.imported_rows, b.error_rows, b.undone_at, d.name, "
                    + "case when b.undone_at is null then import_batch_blocker(b.id) end "
                    + "from import_batch b join account a on a.id = b.created_by_account_id left join account d on d.id = b.undone_by_account_id "
                    + "where b.organization_id = :org and b.unit_id = :u order by b.created_at desc, b.id desc limit :size offset :offset")
                    .param("org", org).param("u", unitId).param("size", page.size()).param("offset", page.offset()).query((rs, n) -> batch(rs)).list();
            List<Latest> latest = jdbc.sql("select distinct on (type) type, created_at, imported_rows from import_batch "
                    + "where organization_id = :org and unit_id = :u and undone_at is null order by type, created_at desc, id desc")
                    .param("org", org).param("u", unitId)
                    .query((rs, n) -> new Latest(ImportType.valueOf(rs.getString(1)), rs.getObject(2, OffsetDateTime.class).toInstant(), rs.getInt(3))).list();
            return new Batches(items, page.page(), page.size(), total, latest);
        });
    }

    private static Batch batch(ResultSet rs) throws SQLException {
        OffsetDateTime undone = rs.getObject(8, OffsetDateTime.class);
        String blocked = rs.getString(10);
        return new Batch(rs.getObject(1, UUID.class), ImportType.valueOf(rs.getString(2)), rs.getObject(3, OffsetDateTime.class).toInstant(), rs.getString(4),
                rs.getInt(5), rs.getInt(6), rs.getInt(7), undone == null ? null : undone.toInstant(), rs.getString(9), undone == null && blocked == null, blocked);
    }

    /** RN-IMP-10: tudo ou nada. 409 se já desfeito ou com movimentação. */
    public void undo(AccountPrincipal who, UUID id, String ip) {
        // Antes de procurar o lote: quem não importa recebe 403, exista o lote ou não.
        if (permissions.effective(who).get(Permission.IMPORT) == Access.NONE) throw new AccessDeniedException("Permission denied");
        UUID org = who.organizationId();
        try {
            transactions.execute(() -> {
                Locked batch = jdbc.sql("select unit_id, type, undone_at is not null, imported_rows from import_batch where organization_id = :org and id = :id for update")
                        .param("org", org).param("id", id)
                        .query((rs, n) -> new Locked(rs.getObject(1, UUID.class), ImportType.valueOf(rs.getString(2)), rs.getBoolean(3), rs.getInt(4)))
                        .optional().orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
                require(who, batch.unitId());
                if (batch.undone()) throw conflict("o lote já foi desfeito");
                String blocked = jdbc.sql("select import_batch_blocker(:id)").param("id", id).query((rs, n) -> rs.getString(1)).list().get(0);
                if (blocked != null) throw conflict("o lote já teve movimentação");
                jdbc.sql("select undo_import_batch(:id)").param("id", id).query((rs, n) -> 1).list();
                jdbc.sql("update import_batch set undone_at = :at, undone_by_account_id = :a where organization_id = :org and id = :id")
                        .param("at", now()).param("a", who.accountId()).param("org", org).param("id", id).update();
                record(who, "import_batch.undone", "import_batch", id, batch.unitId(), Map.of("type", batch.type().name(), "rows", batch.importedRows()), ip);
                return null;
            });
        } catch (DataIntegrityViolationException e) {
            throw conflict("o lote já teve movimentação");
        }
    }

    private OffsetDateTime now() {
        return OffsetDateTime.ofInstant(clock.instant(), ZoneOffset.UTC);
    }

    private void record(AccountPrincipal who, String action, String entity, UUID id, UUID unitId, Map<String, Object> after, String ip) {
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), action, entity, id.toString(), unitId, null, after,
                null, ip));
    }

    private static ApiStatusException refused(String message) {
        return new ApiStatusException(ErrorCode.UNPROCESSABLE, List.of(new ApiError.Field("file", message)));
    }

    private static ApiStatusException conflict(String message) {
        return new ApiStatusException(ErrorCode.CONFLICT, List.of(new ApiError.Field("batch", message)));
    }
}
