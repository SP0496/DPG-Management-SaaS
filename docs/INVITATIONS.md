# Tenant invitations, authentication and KYC

Routes use the existing /api/v1 prefix and response envelope except the provider webhook and local mock inbox. Tenant accounts are provisioned by the owner. The server derives the role from the verified identity and stored account. A new owner needs the configured allowlist or a verified owner claim. The portal choice grants no rights.

## Invitation sequence

| Caller | Operation | Expected result |
| --- | --- | --- |
| Owner | POST /residents with phone and fullName | Creates the tenant profile. Keep its id for subsequent requests. |
| Owner | POST /residents/{profileId}/invitations with propertyId, optionally roomId and bedId | Returns an invitation id and statuses. Owner scope, active property, room association and bed vacancy are checked. No reservation or occupancy change. A sole active property is selected when omitted. Multiple active properties require selection. Existing callers without any active property can issue a profile-only invitation. |
| Owner | GET /residents/invitations with propertyId, status, search, page, size | Shows tenant, expiry, invitation status and deliveryStatus. Refresh after creation to see asynchronous delivery changes. The PENDING filter includes all unexpired open states. |
| Owner | PATCH /residents/invitations/{id}/revoke or POST /residents/invitations/{id}/resend | Cancellation blocks redemption. Resend rotates the secret and returns a new invitation id. After cancellation, issue a new invitation. |
| Public | POST /auth/invitations/verify with phone and inviteCode | Validates a normalized Indian phone and case-sensitive code. Returns VERIFIED and expiresAt only. The code is still needed for first login. |
| Tenant | POST /auth/otp/request and POST /auth/otp/verify with phone, challengeId, otp, inviteCode, or POST /auth/firebase/verify with firebaseIdToken and inviteCode | Authenticates phone ownership independently. First sign-in validates and accepts the invitation in the login transaction. Existing tenants can sign in without an invitation. |
| Signed-in tenant | POST /residents/me/invitations/accept with inviteCode | Accepts an unused invitation bound to this account. |

Every code contains 144 random bits and is stored only as its SHA-256 digest. Code checks lock the latest invitation for the normalized phone and compare the digest in constant time. Five wrong attempts block it. The profile lock serializes invitation creation. Requests are limited to one per minute and five per rolling hour per tenant. INVITATION_EXPIRY_MINUTES defaults to 4320, bounded to 1–43200. Existing callers can set expiresInHours from 1 to 720.

Invitation states include CREATED, SENT, PENDING_VERIFICATION, VERIFIED, ACCEPTED, EXPIRED, CANCELLED and FAILED. Older PENDING and REVOKED values remain readable. VERIFIED refers only to a matching invitation. ACCEPTED requires authentication. Invitation and acceptance notifications use the existing in-app and push delivery service and contain no codes.

## Local checks

Use an isolated development database, dev profile, configured JWT and OTP_HMAC_SECRET and either isolated Redis or developer-only in-memory storage. In a local PowerShell session before starting Spring Boot, enable mocks explicitly.

    $env:SPRING_PROFILES_ACTIVE = 'dev'
    $env:SMS_PROVIDER = 'mock'
    $env:WHATSAPP_PROVIDER = 'mock'
    $env:SMS_ALLOW_IN_MEMORY_FALLBACK = 'true'
    $env:DEV_OTP_RETRIEVAL_ENABLED = 'true'

The development inbox marks delivery MOCKED. No real WhatsApp request is made. With local retrieval enabled, an authenticated owner can read their pending mock message once through POST /dev/invitations/{id}/read from loopback. GET /dev/auth/otp?phone={encodedPhone} retrieves a current mock OTP from loopback. Keep these routes private, disable proxy forwarding to them and never record their bodies. Mock messages exist only in process memory. A restart requires a new invitation. The prod and production profiles exclude both mock providers and retrieval controllers. Missing SMS configuration fails closed and Firebase authentication remains independently configurable.

## Meta WhatsApp Cloud API

Set WHATSAPP_PROVIDER=meta only in prod or production with no dev/test profile. Configure WHATSAPP_GRAPH_VERSION for a supported Graph API version, WHATSAPP_ACCESS_TOKEN with messaging scope, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID, WHATSAPP_APP_SECRET and WHATSAPP_WEBHOOK_VERIFY_TOKEN. Supply secrets externally. Set APP_DOWNLOAD_URL to the approved HTTPS app link, WHATSAPP_INVITATION_TEMPLATE to the approved template name and WHATSAPP_TEMPLATE_LANGUAGE to its exact language code. The ordered template parameters are the app link, invitation code and expiry in India time. Request approval for this body through WhatsApp Manager.

    Welcome to GrihaSutra!

    Your property owner has invited you to join their property.

    Download/Open GrihaSutra:
    {{1}}

    Your invitation verification code:
    {{2}}

    Use this code with your registered mobile number to complete your registration.

    This code expires on {{3}}.

Register the HTTPS callback at /api/v1/webhooks/whatsapp and subscribe the business account to messages. GET verifies the subscription token. POST validates X-Hub-Signature-256 over the raw body, checks account and phone identifiers and applies monotonic status changes by message id. The request is dispatched after database commit. A message id means SUBMITTED. Only signed callbacks can move delivery to SENT, DELIVERED, READ or FAILED.

Explicit throttling is retried twice with increasing delays. Ambiguous transport errors and server failures result in UNKNOWN to prevent duplicate sends. A process crash between commit and final dispatch recording can leave delivery PENDING. For lingering PENDING or UNKNOWN entries, check provider history before using Resend. The old invitation is invalidated on replacement. No recoverable plaintext outbox exists.

Live provider delivery, callback routing, template approval and pricing require operator verification. See the Meta [template request](https://www.postman.com/meta/whatsapp-business-platform/request/q2k7j58/send-sample-text-message) and [message status notifications](https://www.postman.com/meta/whatsapp-business-platform/request/rgtfq23/message-status-update-notifications).

## KYC and migrations

PUT /residents/me accepts idProofType and idProofLast4 together. Separate contact edits preserve identity fields. Review is manual and stores only the document type and final four characters. No document image or third-party identity verification is implemented. The owning account can PATCH /residents/{id}/verify-kyc or PATCH /residents/{id}/reject-kyc with a reason of 1–250 characters. Omit sensitive data from reasons. A rejected tenant resubmits via the same PUT. Profile fields kycStatus, kycRejectionReason and kycVerified distinguish NOT_SUBMITTED, PENDING, REJECTED and VERIFIED. Changes to verified names and identity fields are blocked.

Apply versioned Flyway migrations in order. V10 adds invitation preference, attempt and delivery fields plus indexes. Historical delivery defaults to UNKNOWN. V12 adds the nullable KYC rejection reason while retaining existing verification flags. Snapshot first and validate counts. If reverting application code, disable invitation writes and account for newer invitation enum values before starting an older server. Prefer a forward fix or coordinated restore from an approved recovery point. Keep the applied migrations and records intact.

Run from backend with Maven. Tests use isolated H2, in-memory OTP fixtures and offline WhatsApp transport doubles. Redis behavior also has dedicated unit tests.

    mvn -o "-Dtest=InvitationConcurrencyIntegrationTest,InvitationLifecycleIntegrationTest,WhatsAppDeliveryTest,DevOtpControllerIntegrationTest,DevOtpProductionIsolationTest,OtpAuthenticationIntegrationTest,SecurityIntegrationTest,RedisOtpStorageTest" test
