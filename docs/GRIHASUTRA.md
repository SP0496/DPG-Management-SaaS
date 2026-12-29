# GrihaSutra development and upgrade guide

The app uses one server session for GrihaSutra Kendra and GrihaSutra Tenant. The server determines the role. HTTP paths below are relative to `/api/v1`. See [invitations and KYC](INVITATIONS.md) for invitation state changes, exact Meta parameters and development inbox access.

## Windows development

Use Java 17, Maven, Node/npm, Android SDK, Docker Desktop and a separate local development database. The existing launcher expects the JDK and Maven locations in `scripts/start-backend.ps1`. Check the database URL and volumes before starting. Spring Boot applies migrations automatically. Keep existing secrets, signing files and data intact.

In PowerShell at the repository root, prepare the environment once. If a local file already exists, merge only missing settings. The launcher reads values from that file into its process.

```powershell
Set-Location D:\DPG-Management-SaaS
if (-not (Test-Path -LiteralPath .env)) { Copy-Item -LiteralPath .env.example -Destination .env }
notepad.exe .env
```

Set DB_PASSWORD, a distinct JWT_SECRET and OTP_HMAC_SECRET of at least 32 bytes each, and OWNER_ALLOWLIST_PHONES for a development owner. Use independently generated secrets. Set BANK_ENCRYPTION_KEY to a stable, random 32-byte key encoded as base64. Keep it server-side, back it up securely and plan rotation before rollout. Replacing it without re-encrypting historical revisions makes them unreadable. Configure Redis consistently with Docker. For isolated local testing set the following values in .env.

```dotenv
SPRING_PROFILES_ACTIVE=dev
SMS_PROVIDER=mock
WHATSAPP_PROVIDER=mock
DEV_OTP_RETRIEVAL_ENABLED=true
FIREBASE_AUTH_ENABLED=false
```

Local OTP and mock message retrieval require loopback access. Disable retrieval outside this isolated setup. For live push, configure the existing Firebase project, Admin credentials and matching native Android/iOS files. Never put server secrets in EXPO_PUBLIC variables.

Start Docker Desktop and run the backend in terminal one.

```powershell
Set-Location D:\DPG-Management-SaaS
.\scripts\start-backend.ps1
```

With an Android device or emulator that supports arm64-v8a and USB debugging, run in terminal two. The example uses adb reverse for both API and Metro, so no LAN address or public service is needed. The existing Android build requires the matching local Google services configuration.

```powershell
Set-Location D:\DPG-Management-SaaS\mobile
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:Path = "$env:ANDROID_HOME\platform-tools;$env:Path"
$env:EXPO_PUBLIC_AUTH_PROVIDER = 'backend'
$env:EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8080/api/v1'
npm.cmd ci
$port = 8080
foreach ($line in Get-Content -LiteralPath ..\.env) {
    if ($line -match '^\s*SERVER_PORT\s*=\s*(\d+)\s*$') { $port = [int]$Matches[1] }
}
adb.exe reverse tcp:8080 "tcp:$port"
adb.exe reverse tcp:8081 tcp:8081
npx.cmd expo run:android
```

The phone always uses port 8080 for this setup. The host port is SERVER_PORT from the root .env. Reapply the reverse rules after reconnecting USB. The Android launcher in scripts/run-android.ps1 handles API forwarding for a loopback URL. With an existing debug installation, start Metro using `npx.cmd expo start --dev-client --localhost` and open the app. For emulator networking without adb reverse the host alias is `10.0.2.2`. Native iOS compilation requires a Mac or an authorized build service.

## Owner banking and rent

- GET /owners/me/bank returns masked information. PUT takes accountHolder, bankName, accountNumber, confirmAccountNumber, ifsc, upiId, accountType (SAVINGS or CURRENT), challengeId and otp. Obtain a fresh server OTP for the logged-in owner's phone. The confirmation field is compared and discarded. Each edit creates a new encrypted revision. The response never attests to a beneficiary based on OTP alone.
- A verified current revision requires independent beneficiary evidence. The verification provider and its trusted update channel are outstanding. Never mark rows verified to get around a failed check. Do not enable a destination from the old profile fields.
- POST /payments/resident/checkout-details/{invoiceId} requests a scoped intent for the open balance. A verified UPI destination can be opened externally or rendered as QR. A return from another app gives no credit. Submit the actual reference to POST /payments/submissions. The owner verifies the bank statement and uses POST /payments/submissions/{id}/confirm or /reject. POST /payments records independently checked direct receipts. Consult /payments/ledger and /payments/documents for history. Retained gateway-order PDF routes only serve historical documents.
- Reference checks and locked invoices guard against double credit. CardAcquirer is a provider boundary only. There is no card processor, automatic bank verification, money transfer or automatic refund.

## Bed and settlement workflow

1. After identity review send POST /bookings with reserve=true, residentId, bedId, checkInDate, agreedMonthlyRent and securityDepositAmount in rupees, refundableDepositPaise as the refundable **portion** of the security deposit and includeJoiningDay. Reservations require verified KYC. The legacy immediate check-in contract for already-paid deposits remains for due dates without Pay & Stay fields. It issues ordinary rent invoices and does not record a joining payment.
2. GET /bookings/{id}/stay returns scoped terms, accommodation, status, deductions and history. The tenant sends POST /bookings/{id}/stay/confirm-joining with checkInDate, joiningRentPaise, depositPaise and refundableDepositPaise matching the server quote. Mismatches require another review. A confirmation never records cash.
3. On or after the joining date the owner verifies the full amount independently and posts reference and paymentMethod to /bookings/{id}/stay/activate. Only rent enters the invoice ledger. The held security deposit stays separate. Later invoices contain rent. The joining workflow currently relies on a manually verified receipt.
4. Owners can set noticePeriodDays (0 for one calendar month, 15 or 45) and noticeDeadlineDay (5, 7 or 10) via PATCH /properties/{id}/rent-config with the existing rent settings. The notice deadline is the earlier of the lead-time date and the cutoff in the previous month. The server keeps the original submission and due dates. Late submissions remain open for review.
5. PATCH /bookings/{id}/notice records an owner departure decision or a tenant request. POST /bookings/{id}/stay/review approves or changes the date with a reason. The calendar projects the day after the approved departure. PATCH /bookings/{id}/checkout records physical checkout and releases the bed. Financial closure is separate.
6. POST /bookings/{id}/stay/settle records deductions as an array of reason and amountPaise and optional notes. The server compares the total to the refundable amount held. Record a completed payout with POST /bookings/{id}/stay/refund and reference. For additional dues, record a full, already-received payment with POST /bookings/{id}/stay/settlement-credit and amountPaise, reference and paymentMethod. The assessment remains visible after collection. Neither entry changes rental income. Reconcile independent open rent invoices separately.

## Database changes and recovery

Keep V1–V8 unchanged. V9 adds encrypted bank revisions and UPI intents. V10 adds invitation and delivery safety controls. V11 adds agreement amounts, notices, stay events, deductions and refund evidence. V12 adds KYC rejection reasons. V13 retains joining method and separate settlement payment evidence. V14 adds property notice rules and the dates used for each review. All apply through Flyway.

Before a live upgrade, back up the database, receipts and keys, test restoration and compare counts and balances on a copy. The older bank profile columns may contain cleartext. Restrict access and plan a reviewed migration and retention decision before rollout. Active bank reads use only the new revision store. The following checks summarize unresolved historical items without disclosing references.

```sql
SELECT status, count(*) FROM payment_orders
 WHERE provider_closed = false
   AND status IN ('CREATED','PENDING','PROCESSING','CANCELLED','FAILED')
 GROUP BY status;
SELECT status, ledger_applied, count(*) FROM payment_refunds
 GROUP BY status, ledger_applied;
```

Reconcile outstanding orders and refunds against authoritative records before removing any operational access to historical statements. Preserve unresolved holds. No live reconciliation was performed. For recovery, stop new writes, preserve evidence, prefer a forward repair and coordinate any approved restore with ledger reconciliation. Older binaries may reject newer enum values and miss settlement events.

## Checks

```powershell
Set-Location D:\DPG-Management-SaaS\backend
mvn.cmd clean verify
Set-Location ..\mobile
npm.cmd run typecheck
npm.cmd test -- --runInBand
npm.cmd run export:android
npx.cmd expo export --platform ios
Set-Location android
.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1
```

If the host blocks the Hermes executable, JavaScript-only exports are useful diagnostic checks. They do not verify bytecode or release builds. Use a build host with approved tools for release validation.
