package br.com.ctcore.api.error;

import java.util.HashSet;
import java.util.List;
import java.util.UUID;

/** Ações em lote das listas (issue 799): de 1 a 100 ids, sem repetir. */
public final class BatchIds {
    public static final int MAX = 100;

    private BatchIds() {}

    public static List<UUID> require(String field, List<UUID> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > MAX || new HashSet<>(ids).size() != ids.size() || ids.stream().anyMatch(java.util.Objects::isNull)) {
            throw new ApiValidationException(field, "de 1 a " + MAX + ", sem repetir");
        }
        return ids;
    }
}
