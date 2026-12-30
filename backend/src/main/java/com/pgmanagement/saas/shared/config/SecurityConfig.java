package com.pgmanagement.saas.shared.config;

import com.pgmanagement.saas.shared.security.CustomAccessDeniedHandler;
import com.pgmanagement.saas.shared.security.JwtAuthenticationEntryPoint;
import com.pgmanagement.saas.shared.security.JwtAuthenticationFilter;
import com.pgmanagement.saas.shared.security.SecurityProperties;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;
import org.springframework.web.cors.CorsConfigurationSource;

@Configuration
@EnableWebSecurity
@EnableMethodSecurity
@EnableConfigurationProperties(SecurityProperties.class)
@RequiredArgsConstructor
public class SecurityConfig {

    private final JwtAuthenticationEntryPoint unauthorizedHandler;
    private final CustomAccessDeniedHandler accessDeniedHandler;
    private final JwtAuthenticationFilter jwtAuthenticationFilter;
    private final CorsConfigurationSource corsConfigurationSource;
    private final Environment environment;

    @Value("${app.sms.dev-otp-retrieval.enabled:false}")
    private boolean devOtpRetrievalEnabled;

    @Value("${app.sms.provider:mock}")
    private String smsProviderName;

    @Value("${springdoc.api-docs.enabled:true}")
    private boolean apiDocsEnabled;

    @Value("${springdoc.swagger-ui.enabled:true}")
    private boolean swaggerUiEnabled;

    @Bean
    public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
                .cors(cors -> cors.configurationSource(corsConfigurationSource))
                .csrf(AbstractHttpConfigurer::disable)
                .exceptionHandling(exception -> exception
                        .authenticationEntryPoint(unauthorizedHandler)
                        .accessDeniedHandler(accessDeniedHandler)
                )
                .sessionManagement(session -> session
                        .sessionCreationPolicy(SessionCreationPolicy.STATELESS)
                )
                .headers(headers -> headers
                        .frameOptions(HeadersConfigurer.FrameOptionsConfig::deny)
                        .contentTypeOptions(content -> { })
                        .httpStrictTransportSecurity(hsts -> hsts
                                .includeSubDomains(true)
                                .maxAgeInSeconds(31536000)
                        )
                        .contentSecurityPolicy(csp -> csp
                                .policyDirectives("default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'")
                        )
                        .referrerPolicy(referrer -> referrer
                                .policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN)
                        )
                        .permissionsPolicy(permissions -> permissions
                                .policy("geolocation=(), microphone=(), camera=()")
                        )
                )
                .authorizeHttpRequests(auth -> {
                    auth.requestMatchers(HttpMethod.GET, "/health", "/actuator/health", "/actuator/health/**").permitAll();
                    if (isApiDocsPermitted()) {
                        auth.requestMatchers("/v3/api-docs/**").permitAll();
                    }
                    if (isSwaggerUiPermitted()) {
                        auth.requestMatchers("/swagger-ui/**", "/swagger-ui.html").permitAll();
                    }
                    auth.requestMatchers(HttpMethod.POST, "/auth/otp/request", "/auth/otp/verify", "/auth/firebase/verify", "/auth/token/refresh", "/auth/refresh", "/auth/logout").permitAll();
                    auth.requestMatchers(HttpMethod.POST, "/auth/invitations/verify", "/webhooks/whatsapp").permitAll();
                    auth.requestMatchers(HttpMethod.GET, "/webhooks/whatsapp").permitAll();
                    if (isDevOtpRetrievalPermitted()) {
                        auth.requestMatchers(HttpMethod.GET, "/dev/auth/otp").permitAll();
                    }
                    auth.requestMatchers("/owners/**").hasRole("OWNER");
                    auth.requestMatchers("/properties/**").hasRole("OWNER");
                    auth.requestMatchers("/rooms/**").hasRole("OWNER");
                    auth.requestMatchers("/residents/me/**").hasRole("RESIDENT");
                    auth.requestMatchers("/residents/**").hasRole("OWNER");
                    auth.anyRequest().authenticated();
                });

        http.addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }

    private boolean isDevOtpRetrievalPermitted() {
        return devOtpRetrievalEnabled
                && "mock".equalsIgnoreCase(smsProviderName)
                && !environment.acceptsProfiles(Profiles.of("prod", "production"))
                && environment.acceptsProfiles(Profiles.of("dev", "test"));
    }

    private boolean isApiDocsPermitted() {
        return apiDocsEnabled && (!isProdProfile() || isEnvFlagEnabled("OPENAPI_DOCS_ENABLED"));
    }

    private boolean isSwaggerUiPermitted() {
        return swaggerUiEnabled && (!isProdProfile() || isEnvFlagEnabled("SWAGGER_UI_ENABLED"));
    }

    private boolean isProdProfile() {
        return environment.acceptsProfiles(Profiles.of("prod", "production"));
    }

    private boolean isEnvFlagEnabled(String name) {
        return Boolean.parseBoolean(environment.getProperty(name, "false"));
    }
}
