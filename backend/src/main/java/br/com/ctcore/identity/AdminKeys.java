package br.com.ctcore.identity;

/** RN-ACE-32: what the Owner released to one Administrator link. It means nothing for the other roles. */
public record AdminKeys(boolean refund, boolean cancelCharge, boolean revenue) {
    public enum Key { REFUND, CANCEL_CHARGE, REVENUE }

    public static final AdminKeys NONE = new AdminKeys(false, false, false);
    public static final AdminKeys ALL = new AdminKeys(true, true, true);

    public boolean has(Key key) {
        return switch (key) {
            case REFUND -> refund;
            case CANCEL_CHARGE -> cancelCharge;
            case REVENUE -> revenue;
        };
    }
}
