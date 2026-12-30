package br.com.ctcore.api.error;

import java.util.HashSet;
import java.util.List;
import java.util.UUID;

/** Ações em lote das listas (issue 799): de 1 a 100 ids, sem repetir; o destino que é uma turma leva outro limite (RNF-63). */
public final class BatchIds {
    public static final int MAX = 100;

    private BatchIds() {}

    public static List<UUID> require(String field, List<UUID> ids) {
        return require(field, ids, MAX);
    }

    public static List<UUID> require(String field, List<UUID> ids, int max) {
        if (ids == null || ids.isEmpty() || ids.size() > max || new HashSet<>(ids).size() != ids.size() || ids.stream().anyMatch(java.util.Objects::isNull)) {
            throw new ApiValidationException(field, "de 1 a " + max + ", sem repetir");
        }
        return ids;
    }
}
