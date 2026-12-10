package com.pgmanagement.saas.modules.payment.gateway;

import com.pgmanagement.saas.shared.exception.ServiceUnavailableException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;

import java.util.List;
import java.util.Map;

@Component
public class RestClientEasebuzzHttpClient implements EasebuzzHttpClient {

    private final RestTemplate restTemplate;

    public RestClientEasebuzzHttpClient() {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(10_000);
        factory.setReadTimeout(20_000);
        this.restTemplate = new RestTemplate(factory);
    }

    @Override
    public String postForm(String url, Map<String, String> formParams) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);
        headers.setAccept(List.of(MediaType.APPLICATION_JSON));

        MultiValueMap<String, String> body = new LinkedMultiValueMap<>();
        if (formParams != null) {
            formParams.forEach((k, v) -> {
                if (v != null) {
                    body.add(k, v);
                }
            });
        }

        try {
            ResponseEntity<String> response = restTemplate.postForEntity(
                    url,
                    new HttpEntity<>(body, headers),
                    String.class
            );
            return response.getBody();
        } catch (RestClientException ex) {
            throw new ServiceUnavailableException("Unable to communicate with Easebuzz payment gateway: " + ex.getMessage());
        }
    }
}
