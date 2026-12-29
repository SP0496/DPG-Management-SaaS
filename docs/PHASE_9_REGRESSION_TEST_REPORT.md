# Phase 9G — Regression Test Report

**Date:** 2026-12-24  
**Active Stack:** Expo SDK `54.0.x` / React `19.1.0` / React Native `0.81.5` / API `36` / NDK `27.1.12297006` / New Architecture ON / Hermes ON  
**Physical Device:** `motorola_edge_50_fusion` (`ZA222NB83B`, `4096`-byte kernel) — **PASSED on SDK 53; DISCONNECTED before SDK 54 install/regression**

---

## 1. Automated & Static Regression Results (SDK 54)

| Verification | Command | Result | Details |
| --- | --- | --- | --- |
| TypeScript | `npm.cmd run typecheck` | **PASS** | Exit `0` |
| Expo dependency check | `npx.cmd expo install --check` | **PASS** | `Dependencies are up to date` (exit `0`) |
| Expo Doctor | `npx.cmd expo-doctor` | **PASS (`17/18`)** | Only expected non-CNG notice (`mobile/android/` tracked alongside `app.config.ts`) |
| Full Jest Suite | `npm.cmd test -- --runInBand` | **PASS** | **`19/19` suites, `111/111` tests, `0` failed, `0` skipped (`55.718s`)** |
| Android Debug Build | `gradlew.bat :app:assembleDebug --max-workers=2 --no-daemon` | **PASS** | `BUILD SUCCESSFUL` (`485/485` executed, `76,491,102` bytes, `targetSdkVersion="36"`) |
| Release Security Guard | `gradlew.bat :app:verifyReleaseSecurityConfig --offline --no-daemon` | **PASS (fail-fast)** | Exit `1` as intended (missing upload keystore & production HTTPS URL) |
| 16 KB Static Audit | `scripts/verify-android-16kb.ps1` | **PASS** | `ZIP_ALIGN_P16=PASS`, **`arm64-v8a => 22/22 PASS (0 FAIL)`** (`0x4000`) |

> Note: Jest prints non-failing React 19 `act(...)` warnings from `BottomTabView` and `LeavingResidentsScreen` — zero test failures.

---

## 2. Automated Suite Coverage (19/19 PASS)

- Owner portal: `ownerPortal.test.tsx`, `ownerRoomsNavigation.test.tsx`, `ownerStay.test.tsx`, `ownerOperations.test.tsx`, `ownerLayout.test.tsx`, `ownerPaymentHistory.test.tsx`, `ownerDashboardTelemetry.test.tsx`.
- Tenant portal: `residentPortal.test.tsx`, `tenantLayout.test.tsx`, `verifiedRentPayment.test.tsx`, `androidPdfDownloader.test.ts` (uses `expo-file-system/legacy`).
- Auth & Security: `authFlow.test.tsx`, `backendOtpAuthFlow.test.tsx`, `appSecurity.test.tsx`, `pinRecoveryAuth.test.ts`, `authConfig.test.ts`, `otpConnectivity.test.ts`, `entryRoutes.test.ts`, `startupPerformance.test.tsx`.

---

## 3. Physical-Device Regression Results (`ZA222NB83B`)

| Check | SDK 53 Result | SDK 54 Result | Notes |
| --- | --- | --- | --- |
| Cold launch & Portal UI | **PASS** (`1642` Metro modules, `0` errors) | **BLOCKED** | `adb devices -l` empty after SDK 54 build |
| Owner Login → Dashboard → Logout | **PASS** (`sdk53_owner.png`, `SDK53_OWNER_LOGOUT_OK=True`) | **BLOCKED** | Reconnect `ZA222NB83B` to run |
| Tenant Home & Activated Login | **PASS** (`sdk53_tenant_home_ok.png`, `SDK53_TENANT_HOME_OK=True`) | **BLOCKED** | Reconnect `ZA222NB83B` to run |
| Tenant Drawer Logout (`10/10`) | **1/1 smoke PASS** (`SDK53_TENANT_DRAWER_LOGOUT_OK=True`) | **BLOCKED** (`0/10` executed) | Unexecuted cycles are NOT counted as passed |
| Tenant Profile Sheet Logout (`10/10`) | **1/1 smoke PASS** (`SDK53_TENANT_PROFILE_LOGOUT_OK=True`) | **BLOCKED** (`0/10` executed) | Unexecuted cycles are NOT counted as passed |
| Back safety after logout | **PASS** (`SDK53_BACK_SAFE=True`) | **BLOCKED** | Reconnect `ZA222NB83B` to run |
| Phase 8 Fabric crash (`SurfaceMountingManager.removeViewAt`) | **PASS (`0` hits)** | **NOT RUN** on SDK 54 device | `0` hits in Phase 8 (`20/20`) and SDK 53 (`sdk53_tenant_verified.log`) |
| 16 KB Runtime (`getconf PAGE_SIZE = 16384`) | **BLOCKED** | **BLOCKED** | Physical phone is `4096`-byte kernel; local AVD is `x86_64` while `abiFilters` is `arm64-v8a` |

---

## 4. Release Security Regression (Phase 9F)

- [x] `signingConfigs.debug` fallback removed from `buildTypes.release` in [build.gradle](file:///D:/DPG-Management-SaaS/mobile/android/app/build.gradle).
- [x] `verifyReleaseSecurityConfig` hooked to `preReleaseBuild` (verified exit `1` on SDK 53 & SDK 54 when upload keystore / HTTPS API URL absent).
- [x] `android:usesCleartextTraffic="false"` and `android:allowBackup="false"` verified in [AndroidManifest.xml](file:///D:/DPG-Management-SaaS/mobile/android/app/src/main/AndroidManifest.xml).
- [x] `debug/AndroidManifest.xml` retains `android:usesCleartextTraffic="true"` strictly for local dev/Metro.
- [x] `allowBackup="false"` verified in merged SDK 54 debug manifest.
- [x] No hardcoded production API URL, no embedded signing passwords/keys, no mock OTP bypass added to production configs.
- [ ] **Open release item:** `abiFilters 'arm64-v8a'` remains in `mobile/android/app/build.gradle` / `gradle.properties` for dev builds — review full ABI matrix before Play Store AAB.
