package com.pgmanagement.saas.shared.security;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.github.benmanes.caffeine.cache.Ticker;
import io.github.bucket4j.Bandwidth;
import io.github.bucket4j.Bucket;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.time.Duration;

/**
 * In-memory token bucket rate limiter powered by Bucket4j with bounded Caffeine caches.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 1)
@Slf4j
public class RateLimitingFilter extends OncePerRequestFilter {

    private volatile Cache<String, Bucket> authBuckets;
    private volatile Cache<String, Bucket> generalBuckets;
    private final int authPerMinute;
    private final int generalPerMinute;

    public RateLimitingFilter(
            @Value("${app.security.rate-limit.auth-per-minute:10}") int authPerMinute,
            @Value("${app.security.rate-limit.general-per-minute:120}") int generalPerMinute,
            @Value("${app.security.rate-limit.max-entries:10000}") long maxEntries,
            @Value("${app.security.rate-limit.expire-after-access-minutes:10}") long expireAfterAccessMinutes) {
        if (authPerMinute <= 0) {
            throw new IllegalArgumentException("authPerMinute must be positive");
        }
        if (generalPerMinute <= 0) {
            throw new IllegalArgumentException("generalPerMinute must be positive");
        }
        if (maxEntries <= 0) {
            throw new IllegalArgumentException("maxEntries must be positive");
        }
        if (expireAfterAccessMinutes <= 0) {
            throw new IllegalArgumentException("expireAfterAccessMinutes must be positive");
        }
        this.authPerMinute = authPerMinute;
        this.generalPerMinute = generalPerMinute;
        this.authBuckets = buildCache(maxEntries, expireAfterAccessMinutes, Ticker.systemTicker());
        this.generalBuckets = buildCache(maxEntries, expireAfterAccessMinutes, Ticker.systemTicker());
    }

    static RateLimitingFilter forTesting(
            int authPerMinute,
            int generalPerMinute,
            long maxEntries,
            long expireAfterAccessMinutes,
            Ticker ticker) {
        if (ticker == null) {
            throw new IllegalArgumentException("ticker must not be null");
        }
        RateLimitingFilter filter = new RateLimitingFilter(
                authPerMinute, generalPerMinute, maxEntries, expireAfterAccessMinutes);
        filter.authBuckets = buildCache(maxEntries, expireAfterAccessMinutes, ticker);
        filter.generalBuckets = buildCache(maxEntries, expireAfterAccessMinutes, ticker);
        return filter;
    }

    private static Cache<String, Bucket> buildCache(
            long maxEntries, long expireAfterAccessMinutes, Ticker ticker) {
        return Caffeine.newBuilder()
                .maximumSize(maxEntries)
                .expireAfterAccess(Duration.ofMinutes(expireAfterAccessMinutes))
                .ticker(ticker)
                .build();
    }

    long authBucketCount() {
        return authBuckets.estimatedSize();
    }

    long generalBucketCount() {
        return generalBuckets.estimatedSize();
    }

    void cleanUpCaches() {
        authBuckets.cleanUp();
        generalBuckets.cleanUp();
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        String path = request.getServletPath();
        return path.equals("/health")
                || path.startsWith("/actuator/health")
                || path.startsWith("/swagger-ui")
                || path.startsWith("/v3/api-docs");
    }

    @Override
    protected void doFilterInternal(
            HttpServletRequest request,
            HttpServletResponse response,
            FilterChain filterChain) throws ServletException, IOException {

        String path = request.getServletPath();
        String clientIp = request.getRemoteAddr() != null ? request.getRemoteAddr() : "unknown";

        boolean isAuthRoute = path.startsWith("/auth/");
        Bucket bucket = isAuthRoute
                ? authBuckets.get(clientIp, k -> createBucket(authPerMinute))
                : generalBuckets.get(clientIp, k -> createBucket(generalPerMinute));

        if (bucket.tryConsume(1)) {
            filterChain.doFilter(request, response);
            return;
        }

        log.warn("Rate limit exceeded for IP {} on path {}", clientIp, path);
        response.setHeader("Retry-After", "60");
        SecurityResponseWriter.writeError(
                request,
                response,
                HttpStatus.TOO_MANY_REQUESTS,
                "Too Many Requests",
                "Rate limit exceeded. Please wait 60 seconds before retrying."
        );
    }

    private Bucket createBucket(int capacityPerMinute) {
        Bandwidth limit = Bandwidth.builder()
                .capacity(capacityPerMinute)
                .refillIntervally(capacityPerMinute, Duration.ofMinutes(1))
                .build();
        return Bucket.builder().addLimit(limit).build();
    }
}
