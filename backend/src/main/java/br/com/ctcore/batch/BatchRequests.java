package br.com.ctcore.batch;

import br.com.ctcore.api.error.ApiStatusException;
import br.com.ctcore.api.error.ErrorCode;
import br.com.ctcore.identity.Codes;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Arrays;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Lazy;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * RNF-12, RNF-63: the {@code requestId} of a batch request, kept with the hash of its body. Always called inside the transaction of the batch, as its first write:
 * whoever sends the same id at the same time waits here for the first one to commit, and a batch that fails takes its row with it, so the id is free again.
 */
@Component
public class BatchRequests {
    public enum Action { ONE_OFF_CHARGES, PAYMENTS }

    private record Stored(String action, String bodyHash, String result) {}

    private final JdbcClient jdbc;
    private final ObjectMapper json;

    public BatchRequests(@Lazy JdbcClient jdbc, ObjectMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    /** Hash of the canonical text of a request: a JSON array of the parts, so no value can pass for two. */
    public String hash(Object... parts) {
        return Codes.hash(write(Arrays.asList(parts)));
    }

    /**
     * Empty: the request is new, run the batch and call {@link #finish}. Present: it was already done, and this is what it returned. The same id with another
     * body or action is 409.
     */
    public <T> Optional<T> begin(UUID org, UUID id, Action action, String bodyHash, UUID accountId, Class<T> type) {
        int inserted = jdbc.sql("insert into batch_request (organization_id, id, action, body_hash, created_by_account_id) values (:org, :id, :action, :hash, :by) "
                + "on conflict (organization_id, id) do nothing")
                .param("org", org).param("id", id).param("action", action.name()).param("hash", bodyHash).param("by", accountId).update();
        if (inserted == 1) return Optional.empty();
        Stored stored = jdbc.sql("select action, body_hash, result::text from batch_request where organization_id = :org and id = :id").param("org", org).param("id", id)
                .query((rs, n) -> new Stored(rs.getString(1), rs.getString(2), rs.getString(3))).single();
        if (!stored.action().equals(action.name()) || !stored.bodyHash().equals(bodyHash)) throw new ApiStatusException(ErrorCode.CONFLICT);
        try {
            return Optional.of(json.readValue(stored.result(), type));
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored batch result is not readable", e);
        }
    }

    public void finish(UUID org, UUID id, Object result) {
        jdbc.sql("update batch_request set result = cast(:result as jsonb) where organization_id = :org and id = :id").param("result", write(result))
                .param("org", org).param("id", id).update();
    }

    private String write(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Batch values are not serializable", e);
        }
    }
}
