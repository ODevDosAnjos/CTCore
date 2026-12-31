package br.com.ctcore.features;

import br.com.ctcore.isolation.OrganizationContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/** RN-ORG-18: the one place that reads {@link RequiresFunction}. The provider keeps the web-only tests starting without the database service. */
@Configuration
class FunctionInterceptor implements HandlerInterceptor, WebMvcConfigurer {

    private final ObjectProvider<AcademyFunctions> functions;

    FunctionInterceptor(ObjectProvider<AcademyFunctions> functions) {
        this.functions = functions;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(this);
    }

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
        if (handler instanceof HandlerMethod method) {
            RequiresFunction required = method.getMethodAnnotation(RequiresFunction.class);
            if (required == null) required = method.getBeanType().getAnnotation(RequiresFunction.class);
            if (required != null) functions.getObject().require(OrganizationContext.organizationId(), required.value());
        }
        return true;
    }
}
