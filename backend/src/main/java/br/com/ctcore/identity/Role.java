package br.com.ctcore.identity;

public enum Role {
    COORDINATOR, ADMINISTRATOR, TEACHER, STUDENT, GUARDIAN;

    /** Gestão e painel (RN-ACE-19, D3): tudo que não é portal. */
    public boolean management() {
        return this != STUDENT && this != GUARDIAN;
    }

    /**
     * RN-ACE-19 and RN-ACE-23 (issue 1286): the roles with the 12 hours and one session at a time. The Professor is management for the
     * permissions ({@link #management()}), but not for the session.
     */
    public boolean singleSession() {
        return this == COORDINATOR || this == ADMINISTRATOR;
    }
}
