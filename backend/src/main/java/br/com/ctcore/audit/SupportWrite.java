package br.com.ctcore.audit;

/**
 * RN-PNL-03: while the support writes inside an organization, what the modules record about that account goes out with the platform actor and, when
 * the record has no reason of its own, with the reason given. Set by the support filter around the request, on its thread.
 */
public final class SupportWrite implements AutoCloseable {
    private record Current(AuditActor actor, String reason) {}

    private static final ThreadLocal<Current> CURRENT = new ThreadLocal<>();

    private SupportWrite() {}

    public static SupportWrite open(AuditActor actor, String reason) {
        CURRENT.set(new Current(actor, reason));
        return new SupportWrite();
    }

    static AuditEntry apply(AuditEntry e) {
        Current c = CURRENT.get();
        if (c == null || e.actor().type() != AuditActor.Type.ACCOUNT || !c.actor().accountId().equals(e.actor().accountId())) {
            return e;
        }
        boolean noReason = e.reason() == null && e.reasonCode() == null;
        return new AuditEntry(c.actor(), e.action(), e.entityType(), e.entityId(), e.unitId(), e.before(), e.after(),
                noReason ? c.reason() : e.reason(), e.ip(), e.reasonCode());
    }

    @Override
    public void close() {
        CURRENT.remove();
    }
}
