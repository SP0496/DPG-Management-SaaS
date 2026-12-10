package com.pgmanagement.saas.modules.payment.gateway;

import java.util.Map;

public interface EasebuzzHttpClient {

    String postForm(String url, Map<String, String> formParams);
}
