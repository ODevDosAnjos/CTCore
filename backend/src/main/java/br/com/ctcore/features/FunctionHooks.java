package br.com.ctcore.features;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * What one function does besides being refused (RN-ORG-18): what stays pending when turned off, and what happens at each change. One bean per function, only
 * if it needs one. Every method runs inside the organization transaction of the change.
 */
public interface FunctionHooks {

    record Item(UUID id, String label, LocalDate date, Long amountCents) {}

    /** {@code kind} is the enum of the OpenAPI; each function adds its own. {@code items} may be empty when only the count matters. */
    record Group(String kind, long count, Long amountCents, List<Item> items) {}

    AcademyFunction function();

    /** What the window of turning off lists; groups with nothing stay out. */
    default List<Group> pending(UUID organizationId) {
        return List.of();
    }

    default void switchedOn(UUID organizationId) {}

    default void switchedOff(UUID organizationId) {}
}
