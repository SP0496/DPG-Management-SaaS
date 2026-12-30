package com.pgmanagement.saas;

import com.github.benmanes.caffeine.cache.Ticker;
import com.pgmanagement.saas.shared.security.RateLimitingFilter;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.lang.reflect.Method;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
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
}
