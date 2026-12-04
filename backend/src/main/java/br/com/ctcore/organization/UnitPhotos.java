package br.com.ctcore.organization;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ApiValidationException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.audit.AuditActor;
import br.com.ctcore.audit.AuditEntry;
import br.com.ctcore.audit.AuditService;
import br.com.ctcore.identity.AccountPrincipal;
import br.com.ctcore.isolation.OrganizationTransactions;
import br.com.ctcore.organization.UnitSettings.UnitDetail;
import br.com.ctcore.permission.Access;
import br.com.ctcore.storage.FileStorage;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;

/**
 * RF-ORG-04 (#627): foto de capa e até 6 fotos da estrutura da unidade. Gravam na hora, fora do PUT (D5), sem subir a versão (D8).
 * Só quem tem UNIT_SETTINGS FULL na unidade; unidade de outra organização responde 404. O arquivo antigo sai depois da transação.
 */
@Service
public class UnitPhotos {
    static final int MAX_PHOTOS = 6;
    private static final Logger LOG = LoggerFactory.getLogger(UnitPhotos.class);

    private final JdbcClient jdbc;
    private final OrganizationTransactions transactions;
    private final UnitSettings settings;
    private final AuditService audit;
    private final FileStorage storage;

    public UnitPhotos(@Lazy JdbcClient jdbc, @Lazy OrganizationTransactions transactions, UnitSettings settings, AuditService audit, FileStorage storage) {
        this.jdbc = jdbc;
        this.transactions = transactions;
        this.settings = settings;
        this.audit = audit;
        this.storage = storage;
    }

    private record Files(String cover, List<String> photos) {}

    public UnitDetail replaceCover(AccountPrincipal who, UUID unitId, byte[] content, String ip) {
        requireWrite(who, unitId);
        String name = upload(unitId, content);
        String old = inTransaction(name, () -> {
            Files before = locked(unitId);
            jdbc.sql("update unit set cover_photo = :name where id = :id").param("name", name).param("id", unitId).update();
            record(who, unitId, "unit.photo.add", true, before.cover(), name, ip);
            return before.cover();
        });
        if (old != null) discard(old);
        return read(who, unitId);
    }

    public UnitDetail removeCover(AccountPrincipal who, UUID unitId, String ip) {
        requireWrite(who, unitId);
        String old = transactions.execute(() -> {
            Files before = locked(unitId);
            if (before.cover() == null) return null;
            jdbc.sql("update unit set cover_photo = null where id = :id").param("id", unitId).update();
            record(who, unitId, "unit.photo.remove", true, before.cover(), null, ip);
            return before.cover();
        });
        if (old != null) discard(old);
        return read(who, unitId);
    }

    public UnitDetail add(AccountPrincipal who, UUID unitId, byte[] content, String ip) {
        requireWrite(who, unitId);
        if (transactions.execute(() -> files(unitId, "")).photos().size() >= MAX_PHOTOS) throw full();
        String name = upload(unitId, content);
        inTransaction(name, () -> {
            if (locked(unitId).photos().size() >= MAX_PHOTOS) throw full();
            jdbc.sql("update unit set photos = array_append(photos, :name) where id = :id").param("name", name).param("id", unitId).update();
            record(who, unitId, "unit.photo.add", false, null, name, ip);
            return null;
        });
        return read(who, unitId);
    }

    public UnitDetail remove(AccountPrincipal who, UUID unitId, String photoId, String ip) {
        requireWrite(who, unitId);
        String file = transactions.execute(() -> {
            // Só remove o que está na linha da unidade; o id vindo da URL nunca vira nome de arquivo direto.
            String found = locked(unitId).photos().stream().filter(f -> UnitSettings.Photo.of(f).id().equals(photoId)).findFirst()
                    .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
            jdbc.sql("update unit set photos = array_remove(photos, :name) where id = :id").param("name", found).param("id", unitId).update();
            record(who, unitId, "unit.photo.remove", false, found, null, ip);
            return found;
        });
        discard(file);
        return read(who, unitId);
    }

    private void requireWrite(AccountPrincipal who, UUID unitId) {
        if (settings.access(who, unitId) != Access.FULL) throw new AccessDeniedException("Permission denied");
    }

    // Nome gerado no servidor (unit-<unitId>-<uuid>.<ext>), nunca o do cliente; o tipo vem dos bytes.
    private String upload(UUID unitId, byte[] content) {
        LogoImage image;
        try {
            image = LogoImage.photo(content);
        } catch (IllegalArgumentException e) {
            throw new ApiValidationException("file", e.getMessage());
        }
        String name = "unit-" + unitId + "-" + UUID.randomUUID() + "." + image.extension();
        storage.put(name, image.bytes(), image.contentType());
        return name;
    }

    // Se a transação falhar, o arquivo recém-enviado sai do armazenamento.
    private <T> T inTransaction(String uploaded, java.util.function.Supplier<T> work) {
        try {
            return transactions.execute(work);
        } catch (RuntimeException e) {
            discard(uploaded);
            throw e;
        }
    }

    private UnitDetail read(AccountPrincipal who, UUID unitId) {
        return transactions.execute(() -> settings.loadWithLast(who, unitId)).orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private Files locked(UUID unitId) {
        return files(unitId, " for update");
    }

    private Files files(UUID unitId, String lock) {
        return jdbc.sql("select cover_photo, photos from unit where id = :id" + lock).param("id", unitId)
                .query((rs, i) -> new Files(rs.getString(1), Arrays.asList((String[]) rs.getArray(2).getArray()))).optional()
                .orElseThrow(() -> new ApiStatusException(ErrorCode.NOT_FOUND));
    }

    private static ApiValidationException full() {
        return new ApiValidationException("file", "no máximo " + MAX_PHOTOS + " fotos da estrutura");
    }

    // Só o nome do arquivo e se é a capa; nunca a URL assinada.
    private void record(AccountPrincipal who, UUID unitId, String action, boolean cover, String before, String after, String ip) {
        Map<String, Object> was = new LinkedHashMap<>();
        was.put("file", before);
        Map<String, Object> now = new LinkedHashMap<>();
        now.put("file", after);
        now.put("cover", cover);
        audit.record(new AuditEntry(new AuditActor(AuditActor.Type.ACCOUNT, who.accountId(), who.role().name()), action, "unit", unitId.toString(), unitId,
                was, now, null, ip));
    }

    private void discard(String name) {
        try {
            storage.delete(name);
        } catch (RuntimeException e) {
            LOG.warn("Could not delete unit photo {}: {}", name, e.getClass().getSimpleName());
        }
    }
}
