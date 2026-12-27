package br.com.ctcore.config;

import br.com.ctcore.identity.AccountDataExport;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.ForwardedHeaderFilter;

/**
 * RN-ACE-10, RNF-10: o endereço de quem acessa vem só dos proxies de confiança, nunca do que o visitante escreve. Esquema, host e porta
 * continuam vindo do filtro do Spring, que este substitui (o Spring Boot não registra o dele quando existe outro).
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class ClientAddressFilter extends ForwardedHeaderFilter {
    static final String FRONT_SECRET = "X-Front-Proxy-Secret";
    private static final String FORWARDED_FOR = "X-Forwarded-For";
    private static final String PREFIX = "X-Forwarded-Prefix";
    private static final Logger LOG = LoggerFactory.getLogger(ClientAddressFilter.class);

    private final int hops;
    private final byte[] frontSecret;

    public ClientAddressFilter(@Value("${ctcore.security.proxy.trusted-hops:0}") int hops,
            @Value("${ctcore.security.proxy.front-secret:}") String frontSecret,
            @Value("${ctcore.security.require-https:true}") boolean requireHttps) {
        if (hops < 0) {
            throw new IllegalArgumentException("ctcore.security.proxy.trusted-hops: use 0 ou mais");
        }
        this.hops = hops;
        this.frontSecret = frontSecret.strip().getBytes(StandardCharsets.UTF_8);
        if (hops == 0 && requireHttps) {
            LOG.warn("Nenhum proxy de confiança configurado (TRUSTED_PROXY_HOPS): atrás de um proxy, todos os visitantes contam como um só endereço");
        } else {
            LOG.info("Proxies de confiança: {}; front reconhecido por segredo: {}", hops, this.frontSecret.length > 0);
        }
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String address = address(request);
        super.doFilterInternal(new WithoutPrefix(request), response,
                (req, res) -> chain.doFilter(new WithAddress((HttpServletRequest) req, address), res));
    }

    private String address(HttpServletRequest request) {
        List<String> entries = Collections.list(request.getHeaders(FORWARDED_FOR)).stream()
                .flatMap(line -> Arrays.stream(line.split(",", -1))).map(String::strip).toList();
        int trusted = hops + (fromFront(request) ? 1 : 0);
        LOG.debug("{}: {} endereço(s), {} de confiança", FORWARDED_FOR, entries.size(), trusted);
        int index = entries.size() - trusted;
        return trusted > 0 && index >= 0 && isIp(entries.get(index)) ? entries.get(index) : request.getRemoteAddr();
    }

    /** IPv4 ou IPv6 puro: sem porta, sem nome e sem zona, que aceitaria qualquer texto depois do "%". */
    private static boolean isIp(String entry) {
        return entry.indexOf('%') < 0 && AccountDataExport.mask(entry) != null;
    }

    private boolean fromFront(HttpServletRequest request) {
        String sent = request.getHeader(FRONT_SECRET);
        return frontSecret.length > 0 && sent != null && MessageDigest.isEqual(frontSecret, sent.getBytes(StandardCharsets.UTF_8));
    }

    private static final class WithoutPrefix extends HttpServletRequestWrapper {
        WithoutPrefix(HttpServletRequest request) {
            super(request);
        }

        @Override
        public String getHeader(String name) {
            return PREFIX.equalsIgnoreCase(name) ? null : super.getHeader(name);
        }
    }

    private static final class WithAddress extends HttpServletRequestWrapper {
        private final String address;

        WithAddress(HttpServletRequest request, String address) {
            super(request);
            this.address = address;
        }

        @Override
        public String getRemoteAddr() {
            return address;
        }

        @Override
        public String getRemoteHost() {
            return address;
        }
    }
}
