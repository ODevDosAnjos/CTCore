package br.com.ctcore.integration;

import java.util.Locale;
import org.springframework.beans.factory.InitializingBean;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Modo de cada conexão externa (RNF-40, RNF-41). {@code real} só existe quando as Sprints 22 e 23 criarem o adaptador. */
@ConfigurationProperties("ctcore.integrations")
public class IntegrationProperties implements InitializingBean {

    public static class Connection {
        private String mode = "simulated";
        private String baseUrl;
        public String getMode() { return mode; }
        public void setMode(String mode) { this.mode = mode; }
        /** Lido pelo adaptador real do CEP (o teste aponta a um servidor local) e, só no perfil local, pela caixa de e-mail falsa (#1201). */
        public String getBaseUrl() { return baseUrl; }
        public void setBaseUrl(String baseUrl) { this.baseUrl = baseUrl; }
    }

    private final Connection payment = new Connection();
    private final Connection email = new Connection();
    private final Connection sms = new Connection();
    private final Connection push = new Connection();
    private final Connection challenge = new Connection();
    private final Connection map = new Connection();
    private final Connection metrics = new Connection();
    private final Connection postalCode = new Connection();

    public Connection getPayment() { return payment; }
    public Connection getEmail() { return email; }
    public Connection getSms() { return sms; }
    public Connection getPush() { return push; }
    public Connection getChallenge() { return challenge; }
    public Connection getMap() { return map; }
    public Connection getMetrics() { return metrics; }
    public Connection getPostalCode() { return postalCode; }

    @Override
    public void afterPropertiesSet() {
        modeOf("payment", payment);
        modeOf("email", email);
        modeOf("sms", sms);
        modeOf("push", push);
        modeOf("challenge", challenge);
        modeOf("map", map);
        modeOf("metrics", metrics);
        modeOf("postal-code", postalCode);
    }

    /** Lança IllegalStateException citando a chave e os valores aceitos. */
    public static IntegrationMode modeOf(String name, Connection c) {
        String v = c.getMode() == null ? "" : c.getMode().trim().toUpperCase(Locale.ROOT);
        boolean hasReal = name.equals("postal-code");
        for (IntegrationMode m : IntegrationMode.values()) {
            if (m.name().equals(v) && (m != IntegrationMode.REAL || hasReal)) return m;
        }
        throw new IllegalStateException("Invalid ctcore.integrations." + name + ".mode=" + c.getMode()
                + "; accepted values: simulated, off" + (hasReal ? ", real" : " (real does not exist yet)"));
    }
}
