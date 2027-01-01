# GrihaSutra Phase 4: Seeded Real-Device Signed-In Visual & UX QA Report

**Date:** 2027-01-01  
**Project:** `D:\DPG-Management-SaaS` (`backend/`, `mobile/`, `scripts/`)  
**Branch / HEAD:** `main` @ `95114f44593e21acc3a51dad0aff37b187edbedc`  
**Requirements Covered:** `DEVICE-01` (Wave 1, `scripts/seed-phase4-qa.ps1`), `DEVICE-02` (Wave 2 walkthrough & matrix), `DEVICE-03` (Wave 2 regression & report)  
**Backend Mode:** **Isolated H2 fallback** (`application-test.yml`, `jdbc:h2:mem:pg_test_db;MODE=PostgreSQL`, `127.0.0.1:8083`, mock SMS/WhatsApp, `--app.sms.resend-cooldown-seconds=0 --app.sms.hourly-phone-limit=50 --app.sms.dev-otp-retrieval.enabled=true`, ephemeral random keys). Docker Desktop engine was unavailable; live PostgreSQL 16 `V15__account_deletion.sql` & `ConcurrentPaymentConfirmationPostgresTest` remain deferred to Docker / Phase 5 CI.  
**APK Reused (`D-03`):** `mobile/android/app/build/outputs/apk/debug/app-debug.apk` (`78,109,677` bytes, built `2026-12-26 22:14:39`, SHA-256 `B0CFBF930737903A8E23D6F1F2FDDA8615F5AC26A8F0DAA17F6244782FC5A720`)  
**Verdict:** **`CONDITIONAL PASS`**

> **Important:** Passing debug physical-device QA is **not** evidence of Play Store readiness. Two real defects discovered during this run (**DEFECT-P4-01** blocking `expo start` / `app.config.ts` import of `./src/config/releaseApiUrl`, and **DEFECT-P4-02** washed-out white `"GrihaSutra"` wordmark inside the `#FFFFFF` pill on `QA-05` indigo auth headers), plus Docker PostgreSQL 16 Testcontainers, 16 KB runtime verification (`PAGE_SIZE = 16384`), signed release AAB builds, and `web/` legal/Navbar updates remain open for Phase 5 / Phase 6.

---

## 1. Device & Preflight

| Field | Value |
| --- | --- |
| Physical Device | `motorola_edge_50_fusion` (`ZA222NB83B`, `cuscoi_g`) |
| Android / API | Android **`16`**, API **`36`** |
| CPU ABIs | `arm64-v8a,armeabi-v7a,armeabi` |
| Resolution | `1080 × 2400` px |
| Baseline Density | **`400`** dpi (no override) |
| Baseline Font Scale | **`1.0`** |
| `getconf PAGE_SIZE` | **`4096`** *(4 KB kernel — 16 KB runtime deferred to Phase 5)* |
| Docker Desktop | **Unavailable** (`DOCKER_UNAVAILABLE` — isolated H2 fallback on `127.0.0.1:8083`) |
| Transport | `adb reverse tcp:8081 tcp:8081`, `adb reverse tcp:8080 tcp:8083` (persistent `adb nodaemon server` during run; cleared in cleanup) |
| Metro Bundle | `1841 modules`, `12427ms` (`EXPO_PUBLIC_AUTH_PROVIDER=backend`, `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:8080/api/v1`) |
| APK Install | `adb install -r` → **`Success`** (`ADB_INSTALL_EXIT=0`, reused per `D-03`) |
| Raw Artifacts Location | Strictly outside Git under `C:\Users\satis\.gemini\antigravity\brain\eac994b1-3a53-437e-a82a-e1774af57c3f\scratch\phase4\` (zero `.png` files under `docs/`) |

*(Note: To launch Metro against the unmodified repo despite **DEFECT-P4-01**, an out-of-Git preload shim `scratch/phase4/expo-ts-hook.cjs` resolved `app.config.ts`'s extensionless import of `./src/config/releaseApiUrl.ts` on Node 24.)*

---

## 2. Seeded Fixture Verification Summary (`DEVICE-01`)

Executed `scripts/seed-phase4-qa.ps1 -BaseUrl 'http://127.0.0.1:8083/api/v1'` writing sanitized JSON outside Git to `scratch/phase4/phase4_qa_seed.json`. Zero raw OTPs, invitation codes, JWTs, or secrets logged or stored.

| Fixture Entity | Synthetic Identifier | State / Verification |
| --- | --- | --- |
| Owner (`GrihaSutra Kendra`) | `+919800000001` | Business profile `GrihaSutra QA Holdings`, property `GrihaSutra Executive QA` |
| Property / Room / Beds | Room `101` | `101-A`, `101-B`, `101-C` (`3` total beds, `2` occupied, `1` vacant) |
| Resident A (Active) | `+919800000401` (`Aarav QA Active`) | KYC Verified, pre-warmed, `ACTIVE` on `101-A` (`₹12,000`/mo, `₹24,000` deposit) |
| Resident B (Notice Given) | `+919800000402` (`Meera QA Notice`) | KYC Verified, pre-warmed, `NOTICE_GIVEN` + approved departure on `101-B` (`₹11,000`/mo, `₹22,000` deposit) |
| Resident C (Checked Out) | `+919800000403` (`Priya QA Checkout`) | KYC Verified, pre-warmed, `CHECKED_OUT` from `101-C`, deduction `₹1,500.00`, refund **`REF-QA-P4-0001`** (`₹18,500.00`) |
| Resident D (Unverified KYC) | `+919800000404` (`Rohan QA Unverified`) | Unverified KYC, unassigned |
| Throwaway Resident (`ACCT-02`) | `+919800000499` (`Temp QA Delete`) | Pre-warmed, zero stays/invoices/settlements; deleted on device during Section 3 |
| Invoices | `3` past-due | All `3` literal **`OVERDUE`** (`dashboard.overdueInvoicesCount=3`, total `₹36,500.00`) |
| Payment Submissions | `UTR-QA-P4-PEND`, `UTR-QA-P4-REJ1` | `PENDING_VERIFICATION` (`₹12,500.00`), `REJECTED` (`₹12,000.00`) |
| Complaint & Notifications | `Bathroom tap leaking QA` | `OPEN` (`HIGH`, `PLUMBING`), `ownerNotifs=8`, `residentANotifs=9` |
| Dashboard Reconciliation (`QA-02`) | `/owners/dashboard` vs phone UI | **`activeBookings=2`** (`NOTICE_GIVEN` included), `noticeGivenCount=1`, `occupiedBeds=2/3`, `Security Deposits Held=₹46,000.00`, `pendingVerificationCount=1`, `openComplaintsCount=1` |

---

## 3. Per-Screen Signed-In Results (`DEVICE-02`)

Screenshots live strictly under `scratch/phase4/`.

### Auth & Portal
| Screen / Flow | Result | Evidence / Notes |
| --- | --- | --- |
| Portal Selection | **PASS** | `p4_01_portal.png` — crisp branding, dark status-bar icons, safe areas clean |
| Owner Login Header (`QA-05`) | **DEFECT** | `p4_02_owner_login_brand.png` — crisp white status-bar icons on indigo; **however, white `"GrihaSutra"` wordmark inside `#FFFFFF` pill is nearly invisible (see DEFECT-P4-02)** |
| Tenant Login Header (`QA-05`) | **DEFECT** | `p4_03_tenant_login_brand.png` — same white-on-white `"GrihaSutra"` wordmark issue inside `#FFFFFF` pill (see DEFECT-P4-02) |
| Post-Delete Guest Landing | **PASS** | `p4_36_throwaway_deleted_guest.png` — auto-logged out cleanly to Portal |

### Resident Portal (`GrihaSutra Tenant`)
| Screen / Flow | Result | Evidence / Notes |
| --- | --- | --- |
| Resident A Home (`ACTIVE` + pending UTR) | **PASS** | `p4_04_resident_a_home.png` — amber `Verification Pending` pill, neutral `₹12,500.00`, Room `101 · Bed 101-A`, `₹24,000.00` deposit *(minor banner ambiguity noted in OBS-P4-05)* |
| Resident A `MyPaymentsScreen` (Top & Scroll) | **PASS** | `p4_05_resident_a_payments.png`, `p4_06_resident_a_payments_scroll.png` — `INV-811726D6` shows amber `Verification Pending` (`Was due on 22 Dec 2026 · Payment under review`); `INV-A1E42872` shows plain `OVERDUE`; `INV-D094F732` shows `OVERDUE` + `Payment Not Verified` rejected link |
| Resident A Payment Details (`Current Rent Details`) | **PASS** | `p4_07_resident_a_payment_details.png` — amber `Verification Pending`, `₹12,000` rent + `₹500` utility = `₹12,500.00` |
| Resident A Notifications | **PASS** | `p4_08_resident_a_notifications.png` — badge `9`, includes `Payment Verification Rejected` (`UTR-QA-P4-REJ1`) |
| Resident A Drawer | **PASS** | `p4_09_resident_a_drawer.png` — `My Payments (1)`, `Complaints (1)` *(minor status-bar / initials notes in OBS-P4-04, OBS-P4-05)* |
| Resident A Complaints | **PASS** | `p4_10_resident_a_complaints.png` — `Total: 1`, `Open: 1`, `Bathroom tap leaking QA` |
| Resident A Profile & Account Settings | **PASS** | `p4_11_resident_a_profile.png` — `Active Stay`, `KYC Verified`, `Room 101 · Bed 101-A` |
| **`ACCT-02` Delete Modal (Disabled State)** | **PASS** | `p4_12_delete_modal_disabled.png` — clear Deleted / Legally retained / Requirement disclosure; `Delete Permanently` disabled until typing `DELETE` |
| **`ACCT-02` Delete Account HTTP `409` Blocker** | **PASS** | `p4_13_resident_a_delete_409.png` — inline red alert `"Cannot delete account while you have an active, notice-given, or pending stay. Complete checkout first."`; **`RESIDENT_A_SESSION_INTACT=True`** |
| Resident B Home (`NOTICE_GIVEN`) | **PASS** | `p4_14_resident_b_home.png` — `Notice Given` badge, `Room 101 · Bed 101-B`, `₹0.00` rent, `₹22,000.00` deposit |
| Resident B Profile | **PASS** | `p4_15_resident_b_profile.png` — `Notice Given`, `KYC Verified`, `Move-Out Status` entry |
| Resident B Move-Out Status & Approved Departure | **PASS** | `p4_16_resident_b_moveout.png` — `NOTICE GIVEN`, `Accepted`, `Scheduled Departure Date: 31 Jan 2027`, `Departure approved QA`, `View Checkout Instructions` button; Drawer logout + Back safe (`removeViewAt=0`) |
| Resident C Home (`CHECKED_OUT`) | **PASS** | `p4_18_resident_c_home.png` — `No Active Stay`, `Past Stay Records` (`03 Sept 2026 – 01 Jan 2027`) |
| Resident C Past Stay Summary & Settlement | **PASS** | `p4_19_resident_c_past_stay.png`, `p4_20_resident_c_settlement_refund.png` — `REFUNDED`, `Deep cleaning fee QA ₹1,500.00`, `Final Refund Amount ₹18,500.00`, `Stay History` timeline |
| Resident C Refund Receipt (**`REF-QA-P4-0001`**) | **PASS** | `p4_20b_resident_c_refund_receipt.png` — `GrihaSutra Deposit Refund Receipt`, `Priya QA Checkout`, `₹18,500.00`, **`REF-QA-P4-0001`** |
| Resident C `StayScreen` at **`320/1.5`** (`QA-04` / `P7-06`) | **PASS (header) / OBS** | `p4_21_qa04_stay_320_1.5.png` — `GrihaSutra Executive QA` header stacks cleanly above `Completed Stay` pill (zero `'Execut / ive'` break); minor `₹20,000.`/`00` wrap noted in OBS-P4-03 |
| **`ACCT-02` Throwaway Happy-Path `DELETE`** (`+919800000499`) | **PASS** | `p4_36_throwaway_deleted_guest.png` — pre-delete `GET /users/me`=`200`, typed `DELETE`, confirmed, auto-logged out to Portal (`THROWAWAY_AUTO_LOGOUT_TO_GUEST=True`), post-delete `GET /users/me`=**`401`** |

### Owner Portal (`GrihaSutra Kendra`, `+919800000001`)
| Screen / Flow | Result | Evidence / Notes |
| --- | --- | --- |
| Dashboard (`QA-02` & StatusBar restoration) | **PASS** | `p4_22_owner_dashboard.png`, `p4_23_owner_dashboard_scroll.png` — dark status-bar icons restored cleanly after Tenant→Owner switch; **`Active Tenants: 2` (`2 active stays`)**, `Occupied Beds: 2/3`, `Security Deposits Held: ₹46,000.00`, `Outstanding Rent: ₹36,500`, `Overdue Rent Payments: 3`, `Open Complaints: 1`, `1 Payment Pending Verification [ACTION]`, `Leaving This Month: 1` |
| Payments & Pending Verification Queue | **PASS** | `p4_24_owner_payments_pending.png`, `p4_24b_owner_pending_utr.png` — `Expected Rent: ₹23,000`, `Overdue: ₹36,500 (3)`, `Pending Bank Verification Queue (1 pending)` showing **`UTR-QA-P4-PEND`** (`₹12,500`, `Confirm Bank Credit` / `Reject`) *(minor month-vs-total subtitle note: `0 Paid · 1 Unpaid` for Jan 2027 vs `3 invoices overdue` across all months)* |
| Complaints & Detail Modal (`O17`) | **PASS** | `p4_25_owner_complaints.png`, `p4_26_owner_complaint_detail.png` — `High · Plumbing`, `Open`, `Bathroom tap leaking QA`, `Status Timeline`, `Mark In Progress` & disabled `Resolve` until note entered |
| Leaving Residents | **PASS** | `p4_27_owner_leaving_residents.png` — `Upcoming Move-outs: 1 (Approved dates)`, `This Month: 1 (2027-01 departures)` |
| Notifications | **PASS** | `p4_28_owner_notifications.png` — unread badge `8` |
| Drawer, Properties, Rooms & Beds | **PASS** | `p4_29_owner_drawer.png`, `p4_30_owner_properties.png`, `p4_31_owner_rooms.png` — `1 Rooms · 3 Total Beds`, `Occupied: 2`, `Vacant: 1`, `Maintenance: 0` |
| Tenants / Residents (KYC states) | **PASS** | `p4_32_owner_residents.png`, `p4_32b_owner_tenants_kyc.png` — `Tenants (4)`, `Active: 2`, `Pending KYC: 0` scoped to current property with `Unassigned tenants` tab accessible for `Rohan QA Unverified` |
| Reports & Analytics | **PASS** | `p4_33_owner_reports.png` — `Aug–Jan` 6-month row fits cleanly, `Expected ₹23,000`, `Outstanding ₹36,500`, `Overdue ₹36,500` |
| Profile & Danger Zone (`owner-delete-account-button`) | **PASS** | `p4_34_owner_profile.png`, `p4_35_owner_delete_btn.png` — `Danger Zone -> Delete Account` clearly rendered inside Owner Account Settings (NOT triggered; Owner kept intact) |

*(Note: Transient OTP capture accidentally saved during early Resident A automation was immediately deleted; zero OTP screenshots remain.)*

---

## 4. Phase 3 Fixes On-Device Verification

| ID | Fix | On-Device Result | Notes / Evidence |
| --- | --- | --- | --- |
| `QA-01` | Tenant light StatusBar icons on `#635BFF` indigo header | **PARTIAL** | Crisp light status-bar icons verified on `#635BFF` indigo **auth headers** (`p4_02`, `p4_03`). Seeded Resident A (overdue) and Resident B (`outstandingBalance === 0`) both evaluate `isDarkHeader = false` in `ResidentTabNavigator.tsx` (white header, crisp dark icons); open Tenant Drawer overlay leaves dark icons over its `#635BFF` left strip (**OBS-P4-04**). |
| StatusBar Restore | Owner dark StatusBar icons restored after Tenant→Owner transition | **PASS** | Verified in `p4_22_owner_dashboard.png` (`6:54`, wifi, battery all crisp dark ink on white header). |
| `QA-05` | White pill contrast behind `kendra-brand.png` / `tenant-brand.png` | **FAIL (DEFECT-P4-02)** | `p4_02_owner_login_brand.png`, `p4_03_tenant_login_brand.png` — `#FFFFFF` pill fixed `"Kendra"`/`"Tenant"` dark text, **but washed out the white `"GrihaSutra"` wordmark and arch to near-invisible white-on-white.** |
| `QA-02` | Owner Dashboard `activeBookings` includes `NOTICE_GIVEN` | **PASS** | `p4_22_owner_dashboard.png` shows `Active Tenants: 2 (2 active stays)` matching `Occupied Beds: 2/3` and `Security Deposits Held: ₹46,000.00` while `Leaving This Month: 1`. |
| `QA-03` | `MyPaymentsScreen` & `ResidentHomeScreen` `Verification Pending` badge | **PASS** | `p4_04`, `p4_05`, `p4_06`, `p4_07` — amber `Verification Pending` pill with neutral dark `₹12,500.00` amount and `Was due on 22 Dec 2026 · Payment under review` (plain `OVERDUE` preserved on `INV-A1E42872` and rejected state on `INV-D094F732`). |
| `QA-04` / `P7-06` | `StayScreen` Past Stay Summary wrap at `320/1.5` | **PASS (header) / OBS** | `p4_21_qa04_stay_320_1.5.png` — `GrihaSutra Executive QA` header stacks cleanly above `Completed Stay` pill (zero mid-word wrap). Minor `₹20,000.`/`00` wrap noted on Deposit card (**OBS-P4-03**). |

---

## 5. Authenticated 6-Slot Density / Font-Scale Matrix (`D-06`)

All captures performed via cold launch (`am force-stop` + `am start`) at exact target `wm density` / `font_scale`, explicitly asserting signed-in DOM markers (**NOT SplashScreen**!) before `screencap`.

| Slot | DPI (`1080px`) | Font Scale | Owner Dashboard | Resident A Home | Resident A Payments | Visual Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **`320/1.0`** | `540` | `1.0` | `p4_mat_owner_320_1.0.png` (**AUTH=True**) | `p4_mat_resA_home_320_1.0.png` (**AUTH=True**) | — | **PASS** — clean 2-col Owner KPI, crisp truncation |
| **`320/1.5`** | `540` | `1.5` | `p4_mat_owner_320_1.5.png` (**AUTH=True**) | `p4_mat_resA_home_320_1.5.png` (**AUTH=True**) | `p4_mat_resA_pay_320_1.5.png` (**AUTH=True**) | **PASS** — clean 1-col stack, zero clipping/overlap |
| **`360/1.0`** | `480` | `1.0` | `p4_mat_owner_360_1.0.png` (**AUTH=True**) | `p4_mat_resA_home_360_1.0.png` (**AUTH=True**) | — | **PASS** — clean hierarchy & safe areas |
| **`360/1.5`** | `480` | `1.5` | `p4_mat_owner_360_1.5.png` (**AUTH=True**) | `p4_mat_resA_home_360_1.5.png` (**AUTH=True**) | — | **PASS** — clean 1-col stack, crisp wrapping |
| **`390/1.0`** | `443` | `1.0` | `p4_mat_owner_390_1.0.png` (**AUTH=True**) | `p4_mat_resA_home_390_1.0.png` (**AUTH=True**) | — | **PASS** — full single-line `Overdue: ₹36,500 (3)` |
| **`430/1.5`** | `402` | `1.5` | `p4_mat_owner_430_1.5.png` (**AUTH=True**) | `p4_mat_resA_home_430_1.5.png` (**AUTH=True**) | `p4_mat_resA_pay_430_1.5.png` (**AUTH=True**) | **PASS** — clean stacked actions & tab bar |

*(Plus `p4_21_qa04_stay_320_1.5.png` & `p4_21a_resC_home_320_1.5.png` verified authenticated Resident C at `320/1.5`.)*

---

## 6. Stability & `logcat` Counts (`D-08`)

Full dump archived outside Git at `scratch/phase4/p4_device_logcat.log` (`5,369,528` bytes):

| Metric | Count | Notes |
| --- | --- | --- |
| `FATAL EXCEPTION` (`com.pgmanagement.saas`) | **`0`** | Zero crashes across entire signed-in walkthrough, Delete Account flows, and 6-slot matrix |
| `FATAL EXCEPTION` (unrelated OS apps) | `1` | Pre-existing `com.xiaomi.calendar` (`NoClassDefFoundError: Lmiui/os/Build;`), identical to Phase 10 |
| `SurfaceMountingManager.removeViewAt` | **`0`** | Zero Fabric unmount crashes |
| `ReactNativeJS` Error / Exception / Unhandled | **`0`** | Clean JS runtime throughout |

---

## 7. Automated Regression Suites (`DEVICE-03`)

| Suite | Command | Result |
| --- | --- | --- |
| Mobile TypeScript check | `npm.cmd --prefix mobile run typecheck` | **PASS** (`EXIT=0`, `0` errors) |
| Mobile full Jest suite | `npm.cmd --prefix mobile test -- --runInBand` | **PASS** (**`27/27` suites, `195/195` tests**, `0` failed, `0` skipped, `51.44s`) |
| Backend Maven surefire XMLs *(fresh vs backend src `17:14:06`; reports `17:36:39–17:39:46`)* | `backend/target/surefire-reports/TEST-*.xml` *(zero backend files edited in Phase 4)* | **PASS** (**`30` suites, `133` total: `130` passed, `0` failed, `0` errors, `3` skipped**) |
| PG16 Testcontainers (`ConcurrentPaymentConfirmationPostgresTest`) | Requires Docker Desktop (`"-DargLine=-Dapi.version=1.44"`) | **SKIPPED / DEFERRED** (`DOCKER_UNAVAILABLE` — Docker Desktop engine not running; run in Phase 5 Linux CI) |

---

## 8. Defects, Observations, Cleanup & Out-of-Scope Notes

### Defects & Observations Found (No Repo Source Edits Made)

| ID | Severity | Location | Finding / Repro |
| --- | --- | --- | --- |
| **DEFECT-P4-01** | **High** | `mobile/app.config.ts:4` (introduced in `acb9cb9`) | Extensionless `import { assertValidReleaseApiUrl } from './src/config/releaseApiUrl'` crashes `npx expo start` / `@expo/config` (`evalConfig.js` transpiles only `app.config.ts` via Sucrase + `requireFromString`, throwing `Cannot find module './src/config/releaseApiUrl'`). Fix cleanly (convert validator to `.js`/`.cjs` or inline/transpile) before Phase 5 CI/EAS builds. |
| **DEFECT-P4-02** | **Medium** | `mobile/src/screens/auth/PhoneAuthLayout.tsx` (`QA-05`) | Wrapping `kendra-brand.png` / `tenant-brand.png` in a `#FFFFFF` pill makes `"Kendra"` / `"Tenant"` legible, **but renders the white `"GrihaSutra"` wordmark and pale arch nearly invisible** (`p4_02_owner_login_brand.png`, `p4_03_tenant_login_brand.png`). Needs a dark/navy pill or matching dark-text composite asset. |
| **OBS-P4-03** | Minor | `mobile/src/screens/resident/StayScreen.tsx` (`320/1.5`) | In `p4_21_qa04_stay_320_1.5.png`, the `Security Deposit` card shares a row with the `REFUNDED` badge, wrapping `₹20,000.` / `00` mid-number. Stack vertically at compact width. |
| **OBS-P4-04** | Minor | `ResidentTabNavigator.tsx` / Drawer overlay | In `p4_09_resident_a_drawer.png`, dark status-bar icons sit over the left `#635BFF` indigo drawer masthead. Also note seeded Tenant Home states both triggered white headers (`isDarkHeader = false`), so indigo Tenant Home light status-bar icons were not triggered live. |
| **OBS-P4-05** | Minor | Tenant avatars & Resident A overdue banner | Drawer avatar shows `AA` (`Aarav QA Active`) while top header avatar shows `AQ`. Resident A Home alert banner shows red `"Rent overdue"` with subtitle `"Your payment is awaiting verification."` (combining 2 separate overdue states). |
| **OBS-P4-06** | Info (QA) | `react-native-drawer-layout` on live `wm density` | Changing `wm density` without cold launch (`am force-stop` + `am start`) shifts the drawer ~150px off-origin. QA scripts should always cold-start per DPI slot. |
| **OBS-P4-07** | Info (OS) | Device OS | `com.xiaomi.calendar` logged 1 unrelated `FATAL EXCEPTION` (`NoClassDefFoundError: Lmiui/os/Build;`). |

### Guaranteed Cleanup Verified
- `wm density` → **`Physical density: 400`** (no override)
- `settings get system font_scale` → **`1.0`**
- `adb reverse --list` → **empty**
- Ephemeral H2 backend (`8083`), Metro (`8081`), and persistent `adb nodaemon server` **stopped** (`PORT_8081_BUSY=False`, `PORT_8083_BUSY=False`)
- Raw PNGs and `p4_device_logcat.log` strictly outside Git under `scratch/phase4/` (`DOCS_PNG_COUNT=0`)
- Zero secrets, OTPs, JWTs, or invite codes printed or written to repo files

### Out-of-Scope Notes
- **`P7-02` (Forgot PIN / live Firebase SMS recovery):** Explicitly excluded and untouched.
- **16 KB runtime (`getconf PAGE_SIZE = 16384`) & signed release AAB:** Deferred to Phase 5 (`REL-02..04`).
- **Automated encrypted backups & restore drill:** Deferred to Phase 5 (`REL-01`).
- **Web `Navbar.tsx` health link & Privacy/Terms updates:** Deferred to Phase 6 (`REL-05`).

---

## 9. Final Verdict: **`CONDITIONAL PASS`**

- Real Android 16 signed-in walkthrough (**Owner + Residents A/B/C + Throwaway**), **`QA-02`**, **`QA-03`**, **`QA-04` header**, **`ACCT-02` (`409` blocker + `DELETE` happy-path + `401` invalidation)**, **14 authenticated matrix captures (`320/1.0..430/1.5`)**, **`0` app crashes / `0` `removeViewAt` / `0` `ReactNativeJS` errors**, **`typecheck` (`0` errors)**, **`27/27` Jest (`195/195`)**, and **`130/130` H2 backend tests** all **PASS**.
- **Conditional** due to **DEFECT-P4-01** (`app.config.ts` extensionless `.ts` import breaking `expo start`), **DEFECT-P4-02** (`QA-05` white-on-white `"GrihaSutra"` wordmark inside `#FFFFFF` pill), and Docker-gated PG16 Testcontainers / 16 KB runtime checks deferred to Phase 5.

---

## 10. Post-QA Fixes Applied (Phase 4 Closeout)

- **`DEFECT-P4-01` (Fixed):** Extracted the release API URL validator into native CommonJS `mobile/src/config/releaseApiUrl.cjs`; updated `mobile/app.config.ts` to `require('./src/config/releaseApiUrl.cjs')` and `mobile/src/config/releaseApiUrl.ts` to re-export typed wrappers. Verified `npx expo config --type public` exits `0` with no preload hook.
- **`DEFECT-P4-02` (Fixed):** Recolored pure dark `"Kendra"` and `"Tenant"` subtitle pixels (`other: 0` histogram) in `mobile/assets/kendra-brand.png` and `mobile/assets/tenant-brand.png` to crisp `#FFFFFF` (alpha preserved), removed the white washout pill in `PhoneAuthLayout.tsx`, and visually verified crisp contrast on `#635BFF` indigo previews. Updated `qaDefects.test.tsx` `QA-05` assertion.
- **`OBS-P4-04` (Fixed):** Added conditional `<StatusBar style="light" backgroundColor={RESIDENT_DRAWER_COLORS.primary} />` when `useDrawerStatus() === 'open'` in `mobile/src/components/ResidentDrawerContent.tsx`.
- **Verification:** `npx expo config --type public` (exit `0`), `mobile` `typecheck` (exit `0`), targeted Jest `6/6` suites (`89/89` tests passed).
- **Updated Status:** All code defects (`DEFECT-P4-01`, `DEFECT-P4-02`, `OBS-P4-04`) resolved and verified; Docker-gated PG16 `V15`/Testcontainers and 16 KB runtime remain scoped for Phase 5 (`REL-02..04`).
