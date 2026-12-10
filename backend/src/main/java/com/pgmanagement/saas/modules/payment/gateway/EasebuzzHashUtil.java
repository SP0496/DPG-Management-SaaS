package com.pgmanagement.saas.modules.payment.gateway;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Map;

/**
 * Cryptographic SHA-512 hash helper implementing Easebuzz's official forward,
 * reverse (webhook/callback), retrieve, refund v2, and settlement hash formulas.
 */
public final class EasebuzzHashUtil {

    private EasebuzzHashUtil() {
    }

    public static String sha512Hex(String input) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-512");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder(digest.length * 2);
            for (byte b : digest) {
                sb.append(String.format("%02x", b));
            }
            return sb.toString();
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-512 algorithm unavailable", ex);
        }
    }

    public static boolean constantTimeEquals(String expectedHex, String actualHex) {
        if (expectedHex == null || actualHex == null) {
            return false;
        }
        byte[] a = expectedHex.trim().toLowerCase().getBytes(StandardCharsets.UTF_8);
        byte[] b = actualHex.trim().toLowerCase().getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(a, b);
    }

    /**
     * Forward payment initiation hash:
     * sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5|udf6|udf7|udf8|udf9|udf10|salt)
     */
    public static String generateInitiateHash(
            String key,
            String txnid,
            String amount,
            String productinfo,
            String firstname,
            String email,
            String udf1,
            String udf2,
            String udf3,
            String udf4,
            String udf5,
            String udf6,
            String udf7,
            String udf8,
            String udf9,
            String udf10,
            String salt) {
        String raw = String.join("|",
                safe(key),
                safe(txnid),
                safe(amount),
                safe(productinfo),
                safe(firstname),
                safe(email),
                safe(udf1),
                safe(udf2),
                safe(udf3),
                safe(udf4),
                safe(udf5),
                safe(udf6),
                safe(udf7),
                safe(udf8),
                safe(udf9),
                safe(udf10),
                safe(salt)
        );
        return sha512Hex(raw);
    }

    /**
     * Reverse webhook/callback hash:
     * sha512(salt|status|udf10|udf9|udf8|udf7|udf6|udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
     * (When udf6..udf10 are empty, produces salt|status||||||udf5|udf4|udf3|udf2|udf1|email|firstname|productinfo|amount|txnid|key)
     */
    public static String generateReverseHash(Map<String, String> params, String salt) {
        String raw = String.join("|",
                safe(salt),
                val(params, "status"),
                val(params, "udf10"),
                val(params, "udf9"),
                val(params, "udf8"),
                val(params, "udf7"),
                val(params, "udf6"),
                val(params, "udf5"),
                val(params, "udf4"),
                val(params, "udf3"),
                val(params, "udf2"),
                val(params, "udf1"),
                val(params, "email"),
                val(params, "firstname"),
                val(params, "productinfo"),
                val(params, "amount"),
                val(params, "txnid"),
                val(params, "key")
        );
        return sha512Hex(raw);
    }

    public static boolean verifyReverseHash(Map<String, String> params, String salt, String expectedKey) {
        if (params == null || salt == null || salt.isBlank() || expectedKey == null || expectedKey.isBlank()) {
            return false;
        }
        String receivedKey = params.get("key");
        if (receivedKey == null || !constantTimeEquals(expectedKey, receivedKey)) {
            return false;
        }
        String receivedHash = params.get("hash");
        if (receivedHash == null || receivedHash.isBlank()) {
            return false;
        }
        String computed = generateReverseHash(params, salt);
        return constantTimeEquals(computed, receivedHash);
    }

    /**
     * Transaction Retrieve API v2 / v2.1 hash:
     * sha512(key|txnid|salt)
     */
    public static String generateRetrieveHash(String key, String txnid, String salt) {
        return sha512Hex(String.join("|", safe(key), safe(txnid), safe(salt)));
    }

    /**
     * Refund API v2 hash:
     * sha512(key|merchant_refund_id|easebuzz_id|refund_amount|salt)
     */
    public static String generateRefundV2Hash(
            String key,
            String merchantRefundId,
            String easebuzzId,
            String refundAmount,
            String salt) {
        return sha512Hex(String.join("|",
                safe(key),
                safe(merchantRefundId),
                safe(easebuzzId),
                safe(refundAmount),
                safe(salt)));
    }

    /**
     * Payout / Settlement retrieval hash:
     * sha512(key|start_date|end_date|salt)
     */
    public static String generateSettlementHash(String key, String startDate, String endDate, String salt) {
        return sha512Hex(String.join("|", safe(key), safe(startDate), safe(endDate), safe(salt)));
    }

    private static String val(Map<String, String> params, String key) {
        String v = params.get(key);
        return v == null ? "" : v;
    }

    private static String safe(String value) {
        return value == null ? "" : value;
    }
}
