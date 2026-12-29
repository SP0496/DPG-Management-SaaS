# GrihaSutra — Phase 7 Final Owner + Tenant QA & Release Readiness Master Report

**Date:** 23 December 2026  
**Project:** `D:\DPG-Management-SaaS`  
**Branch / HEAD:** `main` @ `aba3e6efb89f8f69a1672bd7573e8b5105e7af70` (all edits local & uncommitted; zero staging, commits, pushes, resets, or cleans)  
**Git status count:** Starting = **217 entries** · After automated checks = **217 entries** · Final (with this report added) = **218 entries**  
**Physical device:** `motorola_edge_50_fusion` (`cuscoi_g`), serial `ZA222NB83B`, Android 16 (API 36), `1080 × 2400` px, `arm64-v8a`  
**Backend / DB used for QA:** Isolated loopback in-memory H2 Spring Boot backend (`127.0.0.1:8083`, `test` profile, Redis excluded, mock SMS/WhatsApp, Flyway V1–V14) + Metro bundler (`localhost:8081`, `EXPO_PUBLIC_AUTH_PROVIDER=backend`, `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080/api/v1`). No production DB, real OTP, real payment, refund, or real notification was used.

> **Privacy note:** Raw Phase 7 screenshots reside outside Git under `C:\Users\satis\.gemini\antigravity\brain\af87e500-6893-4349-8fe4-7b6be2931956\scratch\qa_7\` (31 PNGs; 3 temporary Owner OTP PNGs were deleted immediately after verification). Phase 5B Owner screenshots remain in `scratch\qa_5b\` (127 PNGs), Phase 5 in `scratch\qa_shots\`, and Tenant Phase 6 in `local-diagnostics\tenantQA\` (489 PNGs, Git-ignored).

---

## 1. Executive Summary & Readiness Verdict

| Scope | Verdict | Summary |
|---|---|---|
| **Owner Portal (GrihaSutra Kendra)** | **HOLD (UI ready, release blocked)** | 88/88 matrix slots captured in Phase 5B with 0 open UI defects; Phase 7 unlocked filled `O17` complaint modal and live `PENDING_VERIFICATION` payment queue; Owner logout exits cleanly to Portal. Blocked by release signing, API 36, Hermes export, Stitch archive, 6 contract-blocked IDs, and `activeBookings` metric semantics. |
| **Tenant Portal (GrihaSutra Tenant)** | **HOLD (P0 crash found)** | 37/47 surfaces passed in Phase 6; **4 more surfaces verified live in Phase 7** (`Payment details`, `Payment verification` pending state, `Checkout instructions`, `Refund receipt`, plus `Past stay` = **5 newly evidenced!**). **NEW P0 CRASH:** Tenant logout crashes Android Fabric (`newArchEnabled=true`) **2/2 times** from both Drawer and Profile sheet. |
| **Combined App / Play Store Release** | **HOLD** | Passing debug builds, `typecheck`, and `104/104` Jest tests do **not** establish Play Store readiness. **P0 Fabric logout crash**, **targetSdk 34 vs API 36 mandate**, **NDK 26 vs 16 KB alignment**, **debug release signing**, **cleartext traffic**, **Forgot-PIN Firebase bypass**, and **Windows Hermes Code Integrity block** must be resolved first. |

---

## 2. Documentation Inventory (Step 1)

| Document | Status | Notes |
|---|---|---|
| `docs/OWNER_APP_VISUAL_QA_REPORT.md` | **Present** | Phase 5 & 5B report (88/88 Owner matrix, 14 defects fixed & retest-verified). |
| `docs/OWNER_UI_AUDIT.md` | **Present** | 54 HTML Stitch entries (45 Kendra, 7 shared, 2 Tenant-only; 6 contract-blocked: 15, 21, 27, 37, 41, 44). |
| `docs/OWNER_UI_IMPLEMENTATION_STATUS.md` | **Present** | Implementation checkpoint (22 Dec 2026); records Code Integrity Event 3077 on `hermesc.exe`. |
| `docs/OWNER_APP_UI_AUDIT.md` | **MISSING** | Not present in `docs/` or anywhere in workspace. |
| `docs/OWNER_APP_UI_FIX_PRIORITY.md` | **MISSING** | Not present in `docs/` or anywhere in workspace. |
| `docs/TENANT_APP_UI_AUDIT.md` | **Present** | 47 Tenant surfaces mapped to `stitch_grihasutra_resident_app (1).zip`. |
| `docs/TENANT_APP_UI_FIX_PRIORITY.md` | **Present** | 22/23 fixes implemented; 1 open (`K`: Kendra branding on shared splash). |
| `docs/TENANT_APP_UI_IMPLEMENTATION_REPORT.md` | **Present** | Implementation log; confirms `104/104` Jest baseline and Owner `SecuritySettingsSection` smoke check. |
| `docs/TENANT_APP_VISUAL_QA_REPORT.md` | **Present** | 489 PNGs (`37 PASS`, `9 BLOCKED`, `1 NEEDS DESIGN CONFIRMATION`). |

---

## 3. Exact Nine Blocked Tenant Surfaces (Step 2)

Source list taken verbatim from `docs/TENANT_APP_VISUAL_QA_REPORT.md`. Five data-gated surfaces were unlocked safely using **isolated in-memory H2 records** (zero real money, refunds, or external notifications); four security/auth surfaces remain **`BLOCKED`** with exact root causes.

| # | Surface (Route) | Why Previously Blocked | State Needed | Safe Reproduction Used | Phase 7 Result | Screenshot(s) (`scratch/qa_7/`) | Final Status |
|---|---|---|---|---|---|---|---|
| 1 | **Payment details** (`MyPayments` submission sheet) | No submitted transfer reference. | `PENDING_VERIFICATION` manual submission. | Tenant A (`+919800000141`) submitted synthetic `UTR-QA-H2-PHASE7` (`₹12,500`, `UPI_MANUAL`) via isolated H2 API. | Rendered cleanly: `Payment Submitted / Awaiting Verification`, `₹12,500.00`, `UPI MANUAL`, `UTR-QA-H2-PHASE7`, `23 Dec 2026`. Matches API JSON exactly. | `EXACT_payment_verification_360_1.0.png` | **PASS** (live `360/1.0`, synthetic H2) |
| 2 | **Payment verification** (`PaymentMethod` post-submit result) | No pending/rejected reference; no UPI/bank action. | Same `SubmissionDetails` pending view after submission. | Shared component `SubmissionDetails` verified via `View Verification Status` on live pending submission `UTR-QA-H2-PHASE7`. *(Owner bank/UPI config skipped due to 60s OTP cooldown — post-submit sheet transition itself not re-run via form submit.)* | Pending verification view and `Refresh Verification Status` verified live with H2 data. Note: `Payments` card badge shows `OVERDUE` while button says `View Verification Status` (minor status-consistency note). | `EXACT_payment_verification_360_1.0.png`, `T_A_payments_360_1.0.png` | **PARTIAL / NEEDS RETEST** (pending view verified; fresh in-sheet form-submit transition + rejected state remain untested) |
| 3 | **Checkout instructions** (`Stay / Notice` sheet) | Requires accepted departure. | `noticeApproved = true` booking. | Tenant A gave move-out notice (`2027-01-31`) → Owner approved via `POST /bookings/{id}/stay/review` in H2. | Opened `Move-Out Status` (`Accepted`) → `View Checkout Instructions` → clean 3-step checklist (`Planned Departure 31 Jan 2027`). | `EXACT_notice_approved_360_1.0.png`, `EXACT_checkout_instructions_360_1.0.png` | **PASS** (live `360/1.0`, synthetic H2) |
| 4 | **Refund receipt** (`Stay` sheet) | Requires recorded refund. | Checked-out + settled booking with `refundReference`. | Tenant B (`+919800000142`) checked out (`2026-12-23`), settled (`₹1,500` deduction `Deep cleaning fee QA`), recorded synthetic refund `REF-QA-H2-PHASE7` (`₹18,500`). | Clean `GrihaSutra Deposit Refund Receipt` at both `360/1.0` and `320/1.5` (`Priya QA Checkout`, `₹18,500.00`, `REF-QA-H2-PHASE7`, booking UUID). | `T_B_refund_receipt_360_1.0.png`, `T_B_refund_receipt_320_1.5.png` | **PASS** (live `360/1.0` & `320/1.5`, synthetic H2) |
| 5 | **Past stay** (`Stay / History`) | No completed historical booking. | `CHECKED_OUT` booking with settlement & refund. | Tenant B completed stay (`01 Sept 2026 – 23 Dec 2026`) opened from Home `Past Stay Records`. | Clean `Past Stay Summary` (`Completed Stay`, `REFUNDED`, deposit, deduction, refund, timeline). Minor `320/1.5` wrap: `Execut / ive` beside `Completed Stay` pill. | `T_B_stay_history_top_360_1.0.png`, `T_B_stay_history_scrolled_360_1.0.png`, `T_B_stay_history_320_1.5.png` | **PASS** (minor `320/1.5` wrap noted) |
| 6 | **App lock** (`Root / AppLock`) | Would enroll lock state on device. | `pinEnabled` / biometric enabled in `SecureStore`. | Not enrolled on device per conservative QA rule; source inspected (`AppLockScreen.tsx`). | Missing device biometric/PIN enrollment session. **Also confirmed `Forgot PIN` in `AppLockScreen.tsx:19-22` hardcodes Firebase Phone Auth!** | none | **BLOCKED** (requires approved local PIN enrollment + Forgot-PIN backend-OTP fix) |
| 7 | **Security setup** (`Root / SecuritySetupModal`) | Never presented during session. | Navigation trigger to `SecuritySetupModal`. | Repo-wide search for `SecuritySetupModal`. | **DEAD / UNWIRED ROUTE:** defined in `SecuritySetupModal.tsx` and registered in `RootNavigator.tsx` lines 37, 73, 79 — **zero callers anywhere in `mobile/src`!** | none | **BLOCKED** (missing navigation trigger in code) |
| 8 | **Change PIN** (`Settings` security modal) | Requires configured local PIN. | Active local PIN in `SecureStore`. | Not enrolled on device; source verified (`SecuritySettingsSection.tsx`). | Modal layout reviewed via code & existing tests only. | none | **BLOCKED** (requires active local PIN enrollment on device) |
| 9 | **Forgot PIN** (`Settings` security modal) | Requires recovery OTP request. | Backend OTP mode support in Forgot PIN. | Source inspection (`SecuritySettingsSection.tsx:20-23,196,217`). | **CONFIRMED AUTH DEFECT:** hardcodes `sendFirebasePhoneOtp` / `confirmFirebaseOtpAndGetIdToken`, bypassing `EXPO_PUBLIC_AUTH_PROVIDER=backend`. **Do not invoke on device until fixed.** | none | **BLOCKED** (confirmed auth-provider mismatch defect) |

---

## 4. Regression, Shared Components & Defects Found (Step 3)

### 4.1 Critical & Functional Defects Found in Phase 7 (Reported, Not Modified)

| ID | Severity | Area / File | Finding & Evidence |
|---|---|---|---|
| **P7-01** | **P0 — Release Blocker** | Tenant Logout (`ResidentDrawerNavigator.tsx` + `RootNavigator.tsx` + `newArchEnabled=true`) | **2/2 reproducible Android Fabric crash on Tenant logout:** both **Drawer Logout** (`ViewGroup [720]`, `T_B_home_360_1.0.png`) and **Profile Sheet Logout** (`ViewGroup [588]`, `O_portal_after_profile_logout_360_1.0.png`) throw `Cannot remove child at index 1 from parent ViewGroup [...], only 2 children in parent` in `SurfaceMountingManager.removeViewAt` / `FabricUIManager`. **Owner logout** (uses JS `OwnerWorkspace` overlay, NOT `@react-navigation/drawer` v7.0.0) exits cleanly to Portal (`O_after_owner_logout_live_360_1.0.png`). Root cause isolated to `@react-navigation/drawer` v7.0.0 unmount race under RN 0.76.3 Fabric. |
| **P7-02** | **P1 — Auth Defect** | `SecuritySettingsSection.tsx:20-23,196,217` & `AppLockScreen.tsx:19-22` | **Forgot PIN hardcodes Firebase Phone Auth**, completely ignoring `EXPO_PUBLIC_AUTH_PROVIDER=backend`. In backend-OTP builds, Forgot PIN attempts to invoke Firebase instead of the StayLedger backend OTP API. |
| **P7-03** | **P2 — Dead Route** | `RootNavigator.tsx:37,73,79` | `SecuritySetupModal` is registered on both Owner and Resident stacks, but **nothing in `mobile/src` navigates to it**. |
| **P7-04** | **P2 — KPI Semantics** | Owner Dashboard backend (`GET /owners/dashboard`) | `activeBookings: 0` (`Active Tenants: 0 / 0 active stays`) even when `occupiedBeds: 1`, `noticeGivenCount: 1`, and `heldDepositsPaise: 2400000` (`₹24,000.00`). Backend excludes `NOTICE_GIVEN` stays from `activeBookings`, which reads misleadingly beside `1/2 Occupied Beds` and `₹24,000.00` deposits (`O_dashboard_p7_live_360_1.0.png`). |
| **P7-05** | **P2 — Status Copy** | `MyPaymentsScreen.tsx` | `Current Month Rent` card displays an amber **`OVERDUE`** badge directly above **`View Verification Status`** while `Home` displays `Verification Pending` (`T_A_payments_360_1.0.png` vs `T_A_home_360_1.0_v2.png`). |
| **P7-06** | **P3 — Compact Wrap** | `StayScreen.tsx` (`Past Stay Summary`) | At `320/1.5`, `"Executive"` breaks mid-word (`Execut / ive`) beside the `Completed Stay` pill (`T_B_stay_history_320_1.5.png`). |

### 4.2 Bonus Owner Surfaces Verified Live in Phase 7
- **`O17` Complaint Details & Resolution modal** (previously blocked in Phase 5B): verified live with Tenant A's `OPEN` ticket (`Bathroom tap leaking QA`). Clean status timeline, notes field, `Mark In Progress`, and disabled `Resolve` until note entered (`O_complaints_filled_live_360_1.0.png`, `O_O17_complaint_detail_live_360_1.0.png`).
- **Owner Pending Bank Verification Queue:** verified live with Tenant A's `UTR-QA-H2-PHASE7` (`₹12,500`, `INV-4EDA1E9E`, `UPI MANUAL`, `PENDING VERIFICATION`) (`O_payments_verification_queue_live_360_1.0.png`).
- **Owner Logout:** verified clean exit to Portal with zero crash (`O_after_owner_logout_live_360_1.0.png`).

### 4.3 Shared Component Import Matrix (`mobile/src/components/`)

| Component | Owner | Tenant | Nav | Auth | Impact Note |
|---|---:|---:|---:|---:|---|
| `AppButton` | 12 | 1 | 1 | 1 | Used across both portals & auth. |
| `AppCard` | 13 | 2 | 1 | 1 | Used across both portals & auth. |
| `AppInput` | 10 | 1 | 0 | 2 | Used across both portals & auth. |
| `AppScreen` | 11 | 2 | 1 | 1 | Shared scroll/safe-area shell. |
| `EmptyState` | 9 | 2 | 1 | 0 | Shared empty state. |
| `ErrorBanner` | 12 | 2 | 1 | 3 | Shared error display. |
| `LoadingView` | 10 | 2 | 0 | 0 | Shared loading indicator. |
| `SectionHeader` | 5 | 2 | 0 | 0 | Shared section header. |
| `SecuritySettingsSection` | 1 | 1 | 0 | 0 | Tenant passes `tenant` prop; Owner retains default layout (both hit P7-02 Forgot-PIN defect). |
| `StatusBadge` | 10 | 2 | 0 | 0 | Shared badge tokens. |
| `FilterChips`, `NotificationsModal`, `StatCard` | Owner-only | 0 | 0–1 | 0 | Owner-only consumers. |
| `PinKeypad` | 0 | 0 | 0 | 1 | `AppLockScreen` only. |
| `QrCodeMatrix` | 0 | 1 | 0 | 0 | Tenant payment sheet only. |
| `SecuritySetupModal` | 0 | 0 | 1 | 0 | Registered in `RootNavigator`; **unwired (P7-03)**. |

### 4.4 Backend vs UI Financial Value Reconciliation

| Portal / Screen | Field | Backend API JSON (`phase7_seed.json`) | Live Phone UI | Match? |
|---|---|---|---|---|
| Tenant A Home / Rent Details | Monthly Rent | `12000.00` | `₹12,000.00` | **EXACT** |
| Tenant A Rent Details | Utility Charges | `500` | `₹500.00` | **EXACT** |
| Tenant A Home / Payments / Sheet | Invoice Total & Due (`INV-4EDA1E9E`) | `12500.00` | `₹12,500.00` | **EXACT** |
| Tenant A Home / Payments | Security Deposit | `24000.00` | `₹24,000.00` | **EXACT** |
| Tenant A Payment Details | Manual Submission (`UTR-QA-H2-PHASE7`) | `12500` (`PENDING_VERIFICATION`) | `₹12,500.00` (`Awaiting Verification`) | **EXACT** |
| Tenant B Past Stay Summary | Original & Refundable Deposit | `20000.00` | `₹20,000.00` | **EXACT** |
| Tenant B Past Stay Summary | Deduction (`Deep cleaning fee QA`) | `150000` paise (`1500`) | `₹1,500.00` | **EXACT** |
| Tenant B Past Stay & Refund Receipt | Final Refund (`REF-QA-H2-PHASE7`) | `1850000` paise (`18500`) | `₹18,500.00` | **EXACT** |
| Owner Dashboard | Occupied / Total Beds | `1` / `2` (`50.0%`) | `1/2` (`50% Occupied`) | **EXACT** |
| Owner Dashboard | Outstanding / Overdue Rent | `23000.00` (`2` invoices) | `₹23,000` (`Overdue: ₹23,000 (2)`) | **EXACT** |
| Owner Dashboard | Rent Collected | `0` | `₹0` | **EXACT** |
| Owner Dashboard | Security Deposits Held | `2400000` paise (`24000`) | `₹24,000.00` | **EXACT** |
| Owner Dashboard | Active Bookings / Notice Given | `0` / `1` | `0 active stays` | **EXACT (see P7-04)** |
| Owner Payments Queue | Pending Verification (`UTR-QA-H2-PHASE7`) | `pendingVerificationCount: 1` | `1 pending` · `₹12,500` | **EXACT** |
| Owner Complaints | Open Complaints | `openComplaintsCount: 1` | `Total 1 / Open 1` | **EXACT** |

*(Owner `expectedMonthlyRent` = `₹12,000.00` API, not shown directly on top fold of `O_dashboard_p7_live_360_1.0.png`.)*

---

## 5. Security, Auth Boundaries & Log Hygiene (Step 3)

| Check | Result | Evidence |
|---|---|---|
| Invalid OTP verification | **PASS** | `POST /auth/otp/verify` with `000000` → **`HTTP 400`**. |
| OTP resend cooldown | **PASS** | Repeat request returned `HTTP 400` (`Please wait 32/60 seconds...`). |
| Invalid / malformed JWT | **PASS** | `GET /owners/dashboard` with bad token → **`HTTP 401`**. |
| Portal separation (Tenant → Owner API) | **PASS** | Tenant A token calling `GET /owners/dashboard` → **`HTTP 403`**. |
| Invitation binding & dev retrieval guards | **PASS** | `DevOtpController`, `DevInvitationController`, `MockSmsProvider`, `MockWhatsAppProvider` all annotated `@Profile("(dev | test) & !prod & !production")`. `DevInvitationController` requires `OWNER` role + loopback + `dev-otp-retrieval.enabled`. |
| `SecurityConfig.java:81` note | **INFO** | Permits `GET /dev/auth/otp` unconditionally in URL matcher; safe in prod **only** because `DevOtpController` is profile-excluded. Recommend scoping matcher under dev/test profile too. |
| Mobile `console.*` logging | **PASS** | **`0`** occurrences of `console.log/warn/error/info/debug` across `mobile/src`. |
| Backend phone / OTP masking | **PASS** | Backend logs mask phone numbers (`+91******0004`) and omit OTP digits. |
| `AndroidManifest.xml:49` cleartext HTTP | **BLOCKER (Release)** | `android:usesCleartextTraffic="true"` must be disabled (`false`) or restricted to debug builds before Play Store submission. |
| `AndroidManifest.xml:53` backups | **WARNING (Release)** | `android:allowBackup="true"`; set to `false` or define strict backup exclusion rules for financial/property app data. |
| `mobile/.env` & `apiClient.ts:23` | **INFO** | Dev `.env` points to `http://127.0.0.1:8080/api/v1` (isolated loopback); `apiClient.ts` falls back to plaintext loopback if `EXPO_PUBLIC_API_BASE_URL` is unset. Production EAS builds **must** supply an HTTPS production URL. |

---

## 6. Automated Checks & Device Restoration (Steps 4 & 5)

| Check | Result | Details |
|---|---|---|
| **TypeScript** (`npm.cmd run typecheck`) | **PASS** | Exit `0` (`TYPECHECK_EXIT=0`). |
| **Mobile Jest Suite** (`npm.cmd test -- --runInBand`) | **PASS** | **18/18 suites passed, 104/104 tests passed, 0 failed, 0 skipped** in `48.933s` (`JEST_EXIT=0`). |
| **Android Debug Build** (`:app:assembleDebug --offline --max-workers=2 --no-daemon`) | **PASS** | **`BUILD SUCCESSFUL in 3m 2s`** (`647 actionable tasks: 39 executed, 608 up-to-date`, `GRADLE_DEBUG_EXIT=0`). |
| **Device cleanup (`ZA222NB83B`)** | **RESTORED** | `wm density reset` → `Physical density: 400` (no override); `font_scale = 1.0`; `adb reverse --list` empty; isolated H2 backend (`task-667`) and Metro (`task-668`) stopped. |

---

## 7. Release Configuration & Google Play 2026 Audit (Step 6)

| Item | Current Value / Config | Play Store / Release Requirement | Status |
|---|---|---|---|
| **Package name** | `com.pgmanagement.saas` (`app.json`, `build.gradle`, `google-services.json` all match) | Unique package ID consistent across Play Console & Firebase | **OK** |
| **Version name / code** | `versionName "1.0.0"`, `versionCode 1` (`eas.json`: `appVersionSource: remote`, `production.autoIncrement: true`) | Increment per release upload | **OK** |
| **Firebase config** | `mobile/google-services.json` & `mobile/android/app/google-services.json` present (`pg-management-saas-ead9c`) | Confirm production SHA-1 / SHA-256 of upload key registered in Firebase before release | **NEEDS UPLOAD KEY** |
| **Target SDK (`build.gradle:8`)** | **`targetSdkVersion = 34`** (`compileSdkVersion = 35`, `minSdkVersion = 24`) | **Google Play mandate (Aug 31, 2026):** new apps & updates for phones/tablets **must target Android 16 (API 36)** or higher. API 34 will be blocked on upload. | **RELEASE BLOCKER** |
| **NDK / 16 KB page size (`build.gradle:11`)** | **`ndkVersion = "26.1.10909125"`** | Google Play 16 KB page alignment (mandatory for Android 15+ updates; strict enforcement **Feb 1, 2027**, extension deadline **May 31, 2026**). NDK r28+ builds 16 KB-aligned `.so` by default. | **RELEASE BLOCKER** |
| **Release signing (`app/build.gradle:58`)** | **`signingConfig signingConfigs.debug`** | Must configure Google Play App Signing with a dedicated **upload key** (stored in EAS Credentials or encrypted CI vault — never committed or printed). | **RELEASE BLOCKER** |
| **ABI filters (`app/build.gradle:40`, `gradle.properties:31`)** | `abiFilters 'arm64-v8a'`, `reactNativeArchitectures=arm64-v8a` | Play Store `.aab` should include 32-bit `armeabi-v7a` (and `x86_64` if desired) or remove hard dev filter. | **RELEASE BLOCKER** |
| **ProGuard / R8 & shrinkResources** | Defaults to `false` (`app/build.gradle:20,59-60`) | Enable & smoke-test R8/ProGuard shrinking on release AAB to reduce binary size and obfuscate code. | **RECOMMENDED** |
| **Hermes (`gradle.properties:42`)** | `hermesEnabled=true` (local `hermesc.exe` blocked by Windows Code Integrity **Event 3077**) | Run release/Hermes export on an approved Linux/macOS CI host or **EAS Cloud Build** (do **not** weaken Windows security). | **RELEASE BLOCKER (LOCAL HOST)** |
| **Production API URL (`mobile/.env`, `apiClient.ts:23`)** | Loopback `http://127.0.0.1:8080/api/v1` | Set HTTPS production `EXPO_PUBLIC_API_BASE_URL` in EAS `production` environment secrets/vars. | **RELEASE BLOCKER** |

### Upload Key & EAS Cloud Build Plan (Awaiting Approval — Do Not Run Yet)
1. **Upload Key (recommended: EAS-managed):** With user approval, run `eas login` + `eas credentials --platform android` to generate/store an encrypted Android upload keystore on EAS servers (or supply an existing offline `.jks` via `credentials.json`, git-ignored). Register the upload key's SHA-1/SHA-256 + Play App Signing key SHA-1/SHA-256 in Firebase Console (`pg-management-saas-ead9c`).
2. **Hermes / API 36 / 16 KB Setup:** Install `expo-build-properties` (or upgrade to an Expo SDK / RN release supporting API 36 + NDK r28+), remove `abiFilters 'arm64-v8a'` for production, switch `usesCleartextTraffic` to debug-only, and build signed `.aab` via `eas build --platform android --profile production` in Expo's Linux cloud container (completely bypasses local Windows Code Integrity Event 3077 without changing Windows security).
3. **Play Store Prerequisites:** Complete Data Safety form, Privacy Policy URL, App Access test credentials (for Play reviewer), content rating, screenshots, and closed testing track (new personal developer accounts require 12+ opted-in testers for 14 days if applicable).

---

## 8. Open Decisions Needed from User (Step 7 — Assets Untouched)

1. **`kendra-brand.png` contrast on `#635BFF` indigo header:** Dark `"Kendra"` lettering has low contrast on Auth screens (`A02–A04`). Approve/provide a light/white PNG variant.
2. **Shared splash branding before portal selection (`K`):** `SplashScreen` displays GrihaSutra Kendra wording/mark before a Tenant chooses the Tenant portal. Confirm whether to keep or make neutral (affects both portals).
3. **Stitch parity archive:** Local `.html`/`.zip` references for Owner (`stitch_grihasutra_kendra`) are missing from the repo; provide if pixel-level parity sign-off is required.
4. **Six contract-blocked Owner Stitch references (`15, 21, 27, 37, 41, 44`):** Confirm whether to defer for v1.0 or authorize backend/API changes.
5. **Approve remediation order for P7-01 & P7-02:** Fix Tenant drawer Fabric logout crash (`@react-navigation/drawer` unmount under `newArchEnabled=true`) and `Forgot PIN` Firebase hardcode (wire to backend OTP when `EXPO_PUBLIC_AUTH_PROVIDER=backend`).
6. **Approve EAS Cloud Build & SDK/API 36 upgrade plan:** Needed to unblock Hermes export, NDK r28 (16 KB), API 36 target, and signed `.aab` creation.

---

## 9. Final Verdict

**HOLD.** Both portals demonstrate strong functional and financial accuracy against isolated H2 backend responses (`104/104` Jest tests, `typecheck` exit `0`, `:app:assembleDebug` PASS, all money values matched to the exact paisa). Release remains held until **P7-01** (Tenant Fabric logout crash), **P7-02** (Forgot-PIN Firebase bypass), **targetSdk 36**, **NDK r28 / 16 KB page alignment**, **proper upload-key signing**, **`usesCleartextTraffic=false`**, **production HTTPS API URL**, and **approved EAS/CI Hermes build** are completed and re-verified.
