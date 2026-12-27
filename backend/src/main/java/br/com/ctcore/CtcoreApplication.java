package br.com.ctcore;

import br.com.ctcore.config.EnvironmentGuard;
import java.util.TimeZone;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class CtcoreApplication {

    static {
        // D4: toda data e hora em UTC; o fuso da unidade só aparece na exibição.
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
    }

    public static void main(String[] args) {
        application().run(args);
    }

    /** Os testes com @SpringBootTest não passam por aqui, então não precisam das variáveis que a conferência exige. */
    public static SpringApplication application() {
        SpringApplication application = new SpringApplication(CtcoreApplication.class);
        application.addInitializers(new EnvironmentGuard());
        return application;
    }
}
