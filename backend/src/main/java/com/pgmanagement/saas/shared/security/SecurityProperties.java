package com.pgmanagement.saas.shared.security;

import com.pgmanagement.saas.shared.util.PhoneNumberUtils;
import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

@ConfigurationProperties(prefix = "app.security")
@Getter
@Setter
public class SecurityProperties {

    private String ownerPhones;

    public Set<String> normalizedOwnerPhones() {
        if (ownerPhones == null || ownerPhones.isBlank()) {
            return Set.of();
        }
        return Arrays.stream(ownerPhones.split(","))
                .map(String::trim)
                .filter(s -> !s.isBlank())
                .map(PhoneNumberUtils::normalizeIndianE164)
                .collect(Collectors.toUnmodifiableSet());
    }
}
