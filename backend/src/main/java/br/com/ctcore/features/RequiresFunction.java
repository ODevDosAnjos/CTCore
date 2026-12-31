package br.com.ctcore.features;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/**
 * RN-ORG-18: the route (or every route of the controller) refuses with 403 FUNCTION_DISABLED while the function is off. Only for routes with an organization
 * scope (management and portal); public routes and jobs ask {@link AcademyFunctions} with the organization they found.
 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequiresFunction {
    AcademyFunction value();
}
