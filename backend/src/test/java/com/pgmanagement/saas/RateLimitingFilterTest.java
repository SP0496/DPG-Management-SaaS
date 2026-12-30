package com.pgmanagement.saas;

import com.github.benmanes.caffeine.cache.Ticker;
import com.pgmanagement.saas.shared.security.RateLimitingFilter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import org.apache.catalina.connector.Connector;
import org.apache.catalina.connector.Request;
import org.apache.catalina.connector.Response;
import org.apache.catalina.valves.RemoteIpValve;
import org.apache.catalina.valves.ValveBase;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.config.YamlPropertiesFactoryBean;
import org.springframework.core.env.StandardEnvironment;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.io.IOException;
import java.lang.reflect.Method;
import java.time.Duration;
import java.util.Properties;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

class RateLimitingFilterTest {

    private static RateLimitingFilter forTesting(
            int authPerMinute,
            int generalPerMinute,
            long maxEntries,
            long expireAfterAccessMinutes,
            Ticker ticker) throws Exception {
        Method method = RateLimitingFilter.class.getDeclaredMethod(
                "forTesting", int.class, int.class, long.class, long.class, Ticker.class);
        method.setAccessible(true);
        return (RateLimitingFilter) method.invoke(
                null, authPerMinute, generalPerMinute, maxEntries, expireAfterAccessMinutes, ticker);
    }

    private static long invokeCount(RateLimitingFilter filter, String methodName) throws Exception {
        Method method = RateLimitingFilter.class.getDeclaredMethod(methodName);
        method.setAccessible(true);
        return (long) method.invoke(filter);
    }

    private static void invokeCleanUp(RateLimitingFilter filter) throws Exception {
        Method method = RateLimitingFilter.class.getDeclaredMethod("cleanUpCaches");
        method.setAccessible(true);
        method.invoke(filter);
    }

    private static MockHttpServletResponse sendRequest(
            RateLimitingFilter filter, FilterChain chain, String method, String path, String remoteAddr)
            throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest(method, path);
        req.setServletPath(path);
        req.setRemoteAddr(remoteAddr);
        MockHttpServletResponse res = new MockHttpServletResponse();
        filter.doFilter(req, res, chain);
        return res;
    }

    @Test
    void blocksExcessRequestsOnFirebaseAuthRoute() throws Exception {
        RateLimitingFilter filter = new RateLimitingFilter(2, 100, 10_000, 10);
        FilterChain chain = mock(FilterChain.class);

        for (int i = 0; i < 2; i++) {
            MockHttpServletResponse res = sendRequest(filter, chain, "POST", "/auth/firebase/verify", "192.168.10.50");
            assertEquals(200, res.getStatus());
        }

        MockHttpServletResponse blockedRes = sendRequest(filter, chain, "POST", "/auth/firebase/verify", "192.168.10.50");
        assertEquals(429, blockedRes.getStatus());
        assertEquals("60", blockedRes.getHeader("Retry-After"));
    }

    @Test
    void boundsAuthAndGeneralCachesAtMaxEntries() throws Exception {
        long maxEntries = 5;
        RateLimitingFilter filter = new RateLimitingFilter(2, 5, maxEntries, 10);
        FilterChain chain = mock(FilterChain.class);

        for (int i = 1; i <= 50; i++) {
            String ip = "198.51.100." + i;
            assertEquals(200, sendRequest(filter, chain, "POST", "/auth/otp/request", ip).getStatus());
            assertEquals(200, sendRequest(filter, chain, "GET", "/properties", ip).getStatus());
        }

        invokeCleanUp(filter);

        long authCount = invokeCount(filter, "authBucketCount");
        long generalCount = invokeCount(filter, "generalBucketCount");
        assertTrue(authCount <= maxEntries, "Expected authBucketCount <= " + maxEntries + " but was " + authCount);
        assertTrue(generalCount <= maxEntries, "Expected generalBucketCount <= " + maxEntries + " but was " + generalCount);
    }

    @Test
    void evictsIdleBucketsAfterExpireAfterAccessAndAllowsFreshBucket() throws Exception {
        AtomicLong nanos = new AtomicLong(0);
        Ticker fakeTicker = nanos::get;
        RateLimitingFilter filter = forTesting(1, 2, 100, 10, fakeTicker);
        FilterChain chain = mock(FilterChain.class);

        String authIp = "198.51.100.77";
        String generalIp = "198.51.100.78";

        assertEquals(200, sendRequest(filter, chain, "POST", "/auth/otp/request", authIp).getStatus());
        assertEquals(429, sendRequest(filter, chain, "POST", "/auth/otp/request", authIp).getStatus());

        assertEquals(200, sendRequest(filter, chain, "GET", "/properties", generalIp).getStatus());
        assertEquals(200, sendRequest(filter, chain, "GET", "/properties", generalIp).getStatus());
        assertEquals(429, sendRequest(filter, chain, "GET", "/properties", generalIp).getStatus());

        nanos.addAndGet(Duration.ofMinutes(11).toNanos());
        invokeCleanUp(filter);

        assertEquals(0, invokeCount(filter, "authBucketCount"));
        assertEquals(0, invokeCount(filter, "generalBucketCount"));

        assertEquals(200, sendRequest(filter, chain, "POST", "/auth/otp/request", authIp).getStatus());
        assertEquals(200, sendRequest(filter, chain, "GET", "/properties", generalIp).getStatus());
    }

    @Test
    void rejectsNonPositiveRateLimitAndCacheBounds() {
        assertEquals(1, RateLimitingFilter.class.getDeclaredConstructors().length);
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(0, 10, 100, 10));
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(10, 0, 100, 10));
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(10, 10, 0, 10));
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(10, 10, -5, 10));
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(10, 10, 100, 0));
        assertThrows(IllegalArgumentException.class, () -> new RateLimitingFilter(10, 10, 100, -1));
    }

    private static MockHttpServletResponse sendThroughRemoteIpValve(
            RemoteIpValve valve,
            RateLimitingFilter filter,
            FilterChain chain,
            String path,
            String remoteAddr,
            String xForwardedFor) throws Exception {
        Connector connector = new Connector();
        org.apache.coyote.Request coyoteRequest = new org.apache.coyote.Request();
        coyoteRequest.remoteAddr().setString(remoteAddr);
        coyoteRequest.requestURI().setString(path);
        if (xForwardedFor != null) {
            coyoteRequest.getMimeHeaders().setValue("x-forwarded-for").setString(xForwardedFor);
        }
        Request request = new Request(connector);
        request.setCoyoteRequest(coyoteRequest);

        Response response = new Response();
        org.apache.coyote.Response coyoteResponse = new org.apache.coyote.Response();
        response.setCoyoteResponse(coyoteResponse);
        response.setRequest(request);

        AtomicReference<MockHttpServletResponse> captured = new AtomicReference<>();
        valve.setNext(new ValveBase() {
            @Override
            public void invoke(Request req, Response res) throws IOException, ServletException {
                MockHttpServletRequest servletRequest = new MockHttpServletRequest("POST", path);
                servletRequest.setServletPath(path);
                servletRequest.setRemoteAddr(req.getRemoteAddr());
                MockHttpServletResponse servletResponse = new MockHttpServletResponse();
                filter.doFilter(servletRequest, servletResponse, chain);
                captured.set(servletResponse);
            }
        });
        valve.invoke(request, response);
        return captured.get();
    }

    private static Properties loadProdYamlProperties() {
        YamlPropertiesFactoryBean yaml = new YamlPropertiesFactoryBean();
        yaml.setResources(new ClassPathResource("application-prod.yml"));
        Properties props = yaml.getObject();
        assertNotNull(props, "application-prod.yml must parse cleanly");
        return props;
    }

    private static String extractInternalProxiesRegex(Properties props) {
        String raw = props.getProperty("server.tomcat.remoteip.internal-proxies");
        assertNotNull(raw, "server.tomcat.remoteip.internal-proxies must be configured");
        assertFalse(raw.isBlank(), "server.tomcat.remoteip.internal-proxies must not be blank");
        // Verify Spring's own placeholder resolver handles the value cleanly
        String resolved = new StandardEnvironment().resolvePlaceholders(raw);
        assertFalse(resolved.contains("${"), "Placeholder must resolve cleanly: " + resolved);
        return resolved;
    }

    @Test
    void prodConfigEnablesNativeForwardedHeadersAndRestrictsTrustedProxies() {
        Properties props = loadProdYamlProperties();
        assertEquals("native", props.getProperty("server.forward-headers-strategy"));

        String regex = extractInternalProxiesRegex(props);
        Pattern pattern = Pattern.compile(regex);

        // Trusted RFC1918 / Docker / loopback addresses
        assertTrue(pattern.matcher("172.18.0.10").matches());
        assertTrue(pattern.matcher("10.0.0.2").matches());
        assertTrue(pattern.matcher("192.168.1.5").matches());
        assertTrue(pattern.matcher("169.254.1.1").matches());
        assertTrue(pattern.matcher("127.0.0.1").matches());
        assertTrue(pattern.matcher("0:0:0:0:0:0:0:1").matches());
        assertTrue(pattern.matcher("::1").matches());

        // Untrusted public IPs must NOT match
        assertFalse(pattern.matcher("203.0.113.10").matches());
        assertFalse(pattern.matcher("203.0.113.50").matches());
        assertFalse(pattern.matcher("8.8.8.8").matches());
    }

    @Test
    void isolatesBucketsBehindTrustedProxyAndIgnoresSpoofedHeaderFromUntrustedPeer() throws Exception {
        Properties props = loadProdYamlProperties();
        String internalProxiesRegex = extractInternalProxiesRegex(props);

        RemoteIpValve valve = new RemoteIpValve();
        valve.setInternalProxies(internalProxiesRegex);

        RateLimitingFilter filter = new RateLimitingFilter(2, 100, 10_000, 10);
        FilterChain chain = mock(FilterChain.class);

        // Trusted Docker proxy (172.18.0.10): two clients get separate buckets
        assertEquals(200, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "172.18.0.10", "198.51.100.1").getStatus());
        assertEquals(200, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "172.18.0.10", "198.51.100.1").getStatus());
        assertEquals(429, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "172.18.0.10", "198.51.100.1").getStatus());
        assertEquals(200, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "172.18.0.10", "198.51.100.2").getStatus());

        // Untrusted public peer (203.0.113.50): spoofed X-Forwarded-For is ignored
        assertEquals(200, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "203.0.113.50", "198.51.100.10").getStatus());
        assertEquals(200, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "203.0.113.50", "198.51.100.11").getStatus());
        assertEquals(429, sendThroughRemoteIpValve(
                valve, filter, chain, "/auth/otp/request", "203.0.113.50", "198.51.100.12").getStatus());
    }
}
