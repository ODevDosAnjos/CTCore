package br.com.ctcore.audit;

import java.util.Map;
import java.util.UUID;

/** One audited change. {@code before}/{@code after} are full maps; the service keeps only changed fields. */
public record AuditEntry(AuditActor actor, String action, String entityType, String entityId, UUID unitId,
        Map<String, Object> before, Map<String, Object> after, String reason, String ip, String reasonCode) {
    /** No code: the reason is plain text (system actions and audits that never had a list). */
    public AuditEntry(AuditActor actor, String action, String entityType, String entityId, UUID unitId, Map<String, Object> before, Map<String, Object> after, String reason,
            String ip) {
        this(actor, action, entityType, entityId, unitId, before, after, reason, ip, null);
    }


    /** RNF-47: the code of the list and the text of OTHER (null for the others). */
    public static AuditEntry coded(AuditActor actor, String action, String entityType, String entityId, UUID unitId, Map<String, Object> before, Map<String, Object> after,
            br.com.ctcore.reason.Reasons.Clean why, String ip) {
        return new AuditEntry(actor, action, entityType, entityId, unitId, before, after, why == null ? null : why.text(), ip, why == null ? null : why.code());
    }
}
