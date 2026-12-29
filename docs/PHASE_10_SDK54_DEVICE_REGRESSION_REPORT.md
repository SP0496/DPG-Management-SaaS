# GrihaSutra Phase 10: Expo SDK 54 Physical-Device Regression Report

**Date:** 2026-12-24  
**Project:** `D:\DPG-Management-SaaS` (`mobile/`)  
**Branch / HEAD:** `main` @ `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`  
**Starting `git status -s` entries:** `243`  
**Final `git status -s` entries:** `244` *(includes this report; zero source edits, zero staging, commit, push, reset, clean, or restore)*  
**Verdict:** **`CONDITIONAL PASS`**

> **Important:** Passing debug physical-device regression is **not** evidence of Play Store readiness. Release signing, production HTTPS URL, release AAB/APK build (Linux CI / approved EAS), `abiFilters 'arm64-v8a'` review, and 16 KB runtime verification remain required before Play Store submission.

---

## 1. Device & Preflight

| Field | Value |
| --- | --- |
| Physical Device | `motorola_edge_50_fusion` (`ZA222NB83B`, `cuscoi_g`) |
| Android / API | Android **`16`**, API **`36`** |
| CPU ABIs | `arm64-v8a,armeabi-v7a,armeabi` |
| Resolution | `1080 × 2400` px |
| Original Density | **`400`** dpi (no override) |
| Original Font Scale | **`1.0`** |
| `getconf PAGE_SIZE` | **`4096`** *(4 KB kernel — cannot count as 16 KB runtime)* |
| Backend | Isolated in-memory H2 Spring Boot (`application-test.yml`, `127.0.0.1:8083`, mock SMS/WhatsApp, ephemeral random keys) |
| Transport | `adb reverse tcp:8081 tcp:8081`, `tcp:8080 tcp:8083` |

---

## 2. APK & Build Verification

| Field | Value |
| --- | --- |
| APK Path | `D:\DPG-Management-SaaS\mobile\android\app\build\outputs\apk\debug\app-debug.apk` |
| Size | `76,491,102` bytes |
| Build Time | `2026-12-24 18:38:47 IST` |
| SHA-256 | `9A0D93F0C7A5DDF6264B558F5C32371483CA6BA8769BE17B284493D812DF552E` |
| Package Version | `versionCode=1`, `versionName=1.0.0`, `minSdk=24`, `targetSdk=36` |
| Install (`adb install -r`) | **`Success`** (`ADB_INSTALL_EXIT=0`, no uninstall/data clear) |
| `zipalign -c -P 16 -v 4` | **`Verification successful` (`EXIT=0`)** |
| Metro Bundle (SDK 54) | `1801 modules`, `11,684,582` bytes (`HTTP 200`), `fabric: true` |

*(No source files were changed in Phase 10, so the Phase 9 debug APK was reused without rebuilding.)*

---

## 3. Per-Screen Results (Native `432 dp` / `1.0`, `ZA222NB83B`)

Screenshots stored locally outside Git under `C:\Users\satis\.gemini\antigravity\brain\af87e500-6893-4349-8fe4-7b6be2931956\scratch\phase10\` (raw `screencap` files stay out of repo for privacy).

### Startup & Entry
| Screen | Result | Screenshot / Evidence |
| --- | --- | --- |
| Splash (`Reanimated 4.1.1` + `Worklets 0.5.1`) | **PASS** | `p10_api36_owner_320_1.5.png`, `p10_api36_owner_430_1.5.png` |
| Portal Selection | **PASS** | `p10_01_portal_live.png` (`fabric: true`, `0` startup errors) |

### Owner Portal (`GrihaSutra Kendra`, `+919800000001`)
| Screen / Flow | Result | Screenshot / Notes |
| --- | --- | --- |
| Login & OTP | **PASS** | `p10_02_owner_login.png`, `p10_03_owner_otp.png` (mock OTP, never printed) |
| Dashboard | **PASS** | `p10_04_owner_dash.png` (`GrihaSutra QA Residency`, `1 Room`, `0/2` beds, `20` unread badge) |
| Properties | **PASS** | `p10_10_owner_properties.png` |
| Rooms & Beds | **PASS** | `p10_05_owner_rooms.png` (`ROOM 101`, `101-A`/`101-B`) |
| Residents / Tenants | **PASS** | `p10_11_owner_tenants.png` (`20` tenants / `20` invites) |
| Payments | **PASS** | `p10_06_owner_payments.png` (`All/Overdue/Pending/Paid/Deposits`, `Rent & dues`) |
| Rent Management | **NOT RUN** (UI) | Covered by `ownerPortal.test.tsx` & `ownerPaymentHistory.test.tsx`; no invoices seeded |
| Complaints & Maintenance | **PASS** | `p10_12_owner_complaints.png` (empty state) |
| Notifications | **PASS** | `p10_14_owner_notifications.png` (`20` unread) |
| Reports & Analytics | **PASS** | `p10_13_owner_reports.png` (`Jul–Dec` 6-month row fits cleanly) |
| Drawer | **PASS** | `p10_09_owner_drawer.png` |
| Profile / Account | **PASS** | `p10_07_owner_profile.png` |
| Logout + Back | **PASS** | `OWNER_LOGOUT_OK=True`, `OWNER_BACK_SAFE=True`, post-20× `OWNER_POST20_LOGOUT_OK=True` |

### Tenant Portal (`GrihaSutra Tenant`, `+919800000801..820`)
| Screen / Flow | Result | Screenshot / Notes |
| --- | --- | --- |
| Login & OTP | **PASS** | `p10_20_tenant_login.png`, `p10_21_tenant_otp.png` |
| Home | **PASS** | `p10_22_tenant_home.png` (unassigned QA state; note minor status-bar contrast defect below) |
| My Room | **PASS** | `p10_23_tenant_room.png` |
| Payments | **PASS** | `p10_24_tenant_payments.png` (`₹0.00`, empty state) |
| Payment Details / Verification | **BLOCKED** | Missing seeded invoice + submitted bank reference in H2 |
| My Stay / Checkout / Past Stay / Settlement / Refund Receipt | **BLOCKED** | Missing active booking + accepted departure + recorded refund fixtures in H2 (covered by Jest `residentPortal.test.tsx`) |
| Complaints | **PASS** | `p10_27_tenant_complaints.png` |
| Notifications | **NOT RUN** (UI) | Unread badge `1` visible; covered by Jest |
| Profile | **PASS** | `p10_25_tenant_profile.png` |
| Drawer | **PASS** | `p10_26_tenant_drawer.png` |
| App Lock & Forgot PIN | **BLOCKED** | App Lock / local PIN not enrolled on device profile; live Firebase SMS requires approval (covered by `pinRecoveryAuth.test.ts` `7/7` & `appSecurity.test.tsx`) |
| Logout (Drawer + Profile Sheet) | **PASS** | See Section 4 (`20/20`) |

---

## 4. Mandatory Logout Stability & `logcat` Findings

| Batch | Cycles | `Back` After Each Logout | `SurfaceMountingManager.removeViewAt` | `FATAL EXCEPTION` (`com.pgmanagement.saas`) | `ReactNativeJS` Errors | Log File |
| --- | --- | --- | --- | --- | --- | --- |
| **Tenant Drawer Logout** | **`10/10 PASS`** | **`10/10` safe** | **`0`** | **`0`** | **`0`** | `scratch\phase10\p10_drawer_10x.log` |
| **Tenant Profile Sheet Logout** | **`10/10 PASS`** | **`10/10` safe** | **`0`** | **`0`** *(1 unrelated `com.xiaomi.calendar` hit)* | **`0`** | `scratch\phase10\p10_profile_10x.log` |
| **Owner Login → Dashboard → Logout** | **PASS (×2)** | **Safe (×2)** | **`0`** | **`0`** | **`0`** | Pre- & post-20× runs |

*(Earlier run saw transient `uiautomator dump: ERROR: could not get idle state` on cycles 4–8 and background-resume timeout on cycles 2–10; fixing the test script to use `--compressed` + retry and `am start -n .MainActivity` achieved a clean **`10/10 + 10/10`** consecutive pass.)*

---

## 5. API 36 Visual & Responsive Checks

- **Native `432 dp / 1.0`:** All inspected Owner (`p10_01`–`p10_14`) and Tenant (`p10_20`–`p10_27`) screens respect Android 16 edge-to-edge top/bottom safe areas and gesture pill spacing with zero clipping or overlap.
- **Density / Font Scale Matrix (`320/1.0`, `320/1.5`, `360/1.0`, `360/1.5`, `390/1.0`, `430/1.5`):** Captured `p10_api36_owner_*.png`. **Honest note:** changing `wm density` / `font_scale` recreated `MainActivity`, so those 6 frames captured the **SplashScreen** (verifying `Reanimated 4` splash scaling cleanly across widths/scales), **not** the authenticated Owner Dashboard; `390/1.5` and `430/1.0` were skipped. Full 88/88 Owner & 489-PNG Tenant visual matrices stand from Phase 5/5B & Tenant QA (identical UI code).

---

## 6. 16 KB Runtime & ZIP Alignment Status

| Check | Result | Evidence |
| --- | --- | --- |
| `zipalign -c -P 16 -v 4` | **PASS** | `Verification successful` (`EXIT=0`) |
| Static ELF (`Phase 9E`) | **PASS** | `arm64-v8a => 22/22 PASS (0 FAIL)` (`0x4000`) |
| 16 KB Runtime (`getconf PAGE_SIZE = 16384`) | **`BLOCKED`** | `ZA222NB83B` reports `4096`; local AVD (`Medium_Phone.avd`) is `x86_64` while `app/build.gradle` restricts `abiFilters 'arm64-v8a'` |

---

## 7. Defects & Observations Recorded (No Source Changes Made)

| # | Severity | Scope | Description |
| --- | --- | --- | --- |
| 1 | **Minor** | Tenant UI / API 36 | Under Android 16 mandatory edge-to-edge, **dark status-bar icons** render over the `#635BFF` indigo Tenant header (`p10_22`, `p10_24`, `p10_25`, `p10_26`), lowering contrast. Owner white header and Portal screen have crisp contrast. |
| 2 | **Minor (Debug-only)** | `expo-dev-launcher 6.0.21` | Tapping **Reload** on the dev-client `SocketTimeoutException` error screen throws `NullPointerException: null cannot be cast to non-null type expo.modules.devlauncher.DevLauncherController` at `ErrorViewModel.onAction:62` (not present in release builds; not GrihaSutra code). |
| 3 | **Info (Unrelated OS app)** | Phone OS | `p10_profile_10x.log` contained 1 `FATAL EXCEPTION` from `com.xiaomi.calendar` (`NoClassDefFoundError: Lmiui/os/Build;`). |
| 4 | **Open Carry-over** | Brand assets | `kendra-brand.png` dark `"Kendra"` on indigo; light wordmark on Tenant OTP screen (`p10_21_tenant_otp.png`). Untouched per rules. |

---

## 8. Final Automated Checks & Cleanup

- `npm.cmd run typecheck`: **PASS** (`P10_TYPECHECK_EXIT=0`)
- `npm.cmd test -- --runInBand`: **PASS** (**`19/19` suites, `111/111` tests, `0` failed, `0` skipped, `49.705s`**)
- Cleanup confirmed: `Physical density: 400`, `font_scale = 1.0`, `adb reverse --list` empty, Metro (`task-1554`) and H2 backend (`task-1555`) stopped.
- Git preserved: `main` @ `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`, `243` → `244` entries.

---

## 9. Final Verdict: **`CONDITIONAL PASS`**

- **Zero crashes** in `com.pgmanagement.saas`, **`20/20`** consecutive Tenant logouts (`10/10` Drawer + `10/10` Profile Sheet, `BACK_SAFE = 20/20`, `removeViewAt = 0`), Owner flows & logout **PASS**, `typecheck` & `19/19` Jest **PASS**, `zipalign -P 16` **PASS**.
- **Conditional** because `16 KB runtime` (`PAGE_SIZE = 16384`), unseeded Tenant booking/payment/checkout/refund/App-Lock/Forgot-PIN states, and authenticated density captures beyond Splash remain **`BLOCKED` / `NOT RUN`**, and the minor Tenant status-bar icon contrast defect remains open. **Do not claim Play Store readiness.**
