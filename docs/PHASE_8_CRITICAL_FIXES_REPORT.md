# GrihaSutra Phase 8: Critical Fixes & Android Release Compliance Report

**Date:** 2026-12-23
**Project:** `D:\DPG-Management-SaaS`
**Branch:** `main`
**Baseline Commit:** `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`
**Starting `git status -s` entries:** `218`
**Final `git status -s` entries:** `225` (includes this report; all prior uncommitted work preserved — no `git add`, `commit`, `push`, `reset`, `clean`, or `restore` performed)
**Device:** Physical `motorola_edge_50_fusion` (`ZA222NB83B`), Android 4 KB kernel — no emulator used
**Verdict:** **`HOLD`**

> Passing TypeScript, Jest, and Android debug builds (plus fixing P0/P1 defects) do **not** establish Play Store or production readiness. Several Play Store compliance, signing, build, and runtime verification blockers remain open below.

---

## Executive Summary

| # | Area | Severity | Phase 8 Status | Notes |
| --- | --- | --- | --- | --- |
| 1 | Tenant Logout Crash (RN 0.76.3 Fabric) | **P0** | **FIXED & VERIFIED** | `10/10` Drawer logouts + `10/10` Profile Sheet logouts + Owner logout PASS; `0` Fabric crash hits post-fix |
| 2 | Forgot PIN Hardcoded Firebase Provider | **P1** | **FIXED (UNIT-VERIFIED)** | Routed through `EXPO_PUBLIC_AUTH_PROVIDER` via `pinRecoveryAuth.ts` with cross-account guard; `7/7` new unit tests + `appSecurity.test.tsx` PASS; live device App-Lock OTP run not executed (App Lock not enrolled on phone; live Firebase SMS requires approval) |
| 3 | Dead `SecuritySetupModal` Route | P2 | **DOCUMENTED** | Zero callers in `mobile/src`; left unchanged, removal proposed unless product wants forced post-onboarding setup |
| 4 | Target API 36 & 16 KB Page Size | **Release Blocker** | **AUDITED — UPGRADE PENDING APPROVAL** | `targetSdkVersion = 34`, `ndkVersion = 26.1.10909125`; ZIP `zipalign -P 16` PASS, ELF `LOAD` alignment `1/21` OK / `20/21` 4 KB (`0x1000`); 16 KB runtime **BLOCKED** (4 KB phone) |
| 5 | Release Signing (`signingConfigs.debug`) | **Release Blocker** | **HARDENED (KEY REQUIRED)** | Debug fallback removed; no existing upload key found; fail-fast Gradle guard added; user must create and back up upload keystore |
| 6 | Network Security & `allowBackup` | High / Release | **HARDENED & VERIFIED** | `usesCleartextTraffic="false"` and `allowBackup="false"` in `main`; debug manifest keeps `usesCleartextTraffic="true"`; Gradle release guard blocks missing/HTTP/localhost API URLs |

---

## Preflight & Environment Cleanup

- **Device:** `ZA222NB83B` (`motorola_edge_50_fusion`), `Physical density: 400`, `font_scale = 1.0`, `adb reverse --list` empty at preflight and after cleanup.
- **No upload/production keystore found:** Searched repository (excluding `node_modules` and `debug.keystore`) for `*.jks`, `*.keystore`, `*.p12`, `credentials.json`. Environment variables `GS_UPLOAD_STORE_FILE`, `MYAPP_UPLOAD_STORE_FILE`, `ANDROID_KEYSTORE_PATH`, and `GOOGLE_SERVICES_JSON` were all unset.
- **Cleanup verified:** Local H2 test backend and Metro processes stopped; device density reset (`400`), `font_scale` confirmed `1.0`, `adb reverse --list` empty.

---

## 1. P0 — Tenant Logout Crash

- **Defect:** Logging out of the Tenant portal crashed the Android app under React Native 0.76.3 Fabric (`New Architecture`).
- **Pre-fix Reproduction & Evidence:**
  - Saved logcat: `C:\Users\satis\.gemini\antigravity\brain\af87e500-6893-4349-8fe4-7b6be2931956\scratch\phase8\p0_logout_crash_before.log` (`5,248,500` bytes).
  - Exact exception recorded at `12-23 18:06:10.378` / `18:06:10.406`:
    ```text
    E/unknown:MountItemDispatcher(20860): java.lang.IllegalStateException: Cannot remove child at index 1 from parent ViewGroup [914], only 2 children in parent. Warning: childCount may be incorrect!
        at com.facebook.react.fabric.mounting.SurfaceMountingManager.removeViewAt(SurfaceMountingManager.java:588)
        at com.facebook.react.fabric.mounting.SurfaceMountingManager.removeViewAt(SurfaceMountingManager.java:563)
    ```
- **Root Cause:** `@react-navigation/drawer` (`7.0.0`) mounted a nested `RNGestureHandlerRootView` (`tag=918`) holding the drawer `ViewGroup` (`tag=914`, `[drawerElement, mainContent]`) inside `RootStack`'s `ScreenStack` (`tag=156`, `react-native-screens` `4.1.0`). On auth-state transition (Tenant -> Guest), Fabric tore down the drawer container while `ScreenStack` removed the screen, producing a `childCount` mismatch on `ViewGroup [914]`.
- **Constraints Respected:** Kept New Architecture enabled, did **not** patch React Native, and did **not** change any dependency versions.
- **Files Modified:**
  - [App.tsx](file:///D:/DPG-Management-SaaS/mobile/App.tsx) — wrapped app root in `<GestureHandlerRootView style={{ flex: 1 }}>`.
  - [RootNavigator.tsx](file:///D:/DPG-Management-SaaS/mobile/src/navigation/RootNavigator.tsx) — keyed `<NavigationContainer key={portalKey}>` by portal (`'app-lock' | 'auth-<role>' | 'guest'`), set `animation: 'none'` on `RootStack.Navigator`, rendered `<ResidentDrawerNavigator />` **directly** inside `<NavigationContainer>` (removing the redundant outer `ScreenStack`; updated `subscribeNotificationOpens` navigation payload), and moved `{!isAppLocked && <OwnerVerified />}` **outside** `<NavigationContainer key={portalKey}>` so Owner's `"Mobile number verified."` overlay survives `Auth -> Owner` remount.
  - [ResidentDrawerNavigator.tsx](file:///D:/DPG-Management-SaaS/mobile/src/navigation/ResidentDrawerNavigator.tsx) — set `detachInactiveScreens={false}` on `<Drawer.Navigator>`.
  - [ResidentDrawerContent.tsx](file:///D:/DPG-Management-SaaS/mobile/src/components/ResidentDrawerContent.tsx) — calls `closeDrawer()` before `Alert.alert`, defers `signOut()` via `requestAnimationFrame`.
  - [ResidentProfileScreen.tsx](file:///D:/DPG-Management-SaaS/mobile/src/screens/resident/ResidentProfileScreen.tsx) — calls `setSheet(undefined)` before `requestAnimationFrame(() => void signOut())`.
- **Tests & Actual Results (on `ZA222NB83B`):**
  - **Tenant Drawer Logout:** **`10/10 PASS`** (`DRAWER_1..10=PASS`, `BACK_AFTER_LOGOUT_SAFE=True`).
  - **Tenant Profile Sheet Logout:** **`10/10 PASS`** (`PROFILE_1..10=PASS`, `BACK_AFTER_PROFILE_LOGOUT_SAFE=True`).
  - **Owner Login / Dashboard / Logout:** **`OWNER_DASH_OK=True | OWNER_LOGOUT_OK=True`**.
  - **Post-fix logcat check (`Cannot remove child at index` / `SurfaceMountingManager.removeViewAt`):**
    - `scratch\phase8\p0_logout_fix_after.log` (`4,385,978` bytes): **`0` hits**.
    - `scratch\phase8\p0_profile_10x_after.log` (`2,989,276` bytes): **`0` hits**.
- **Limits:** Tested against the local isolated H2 backend using synthetic resident accounts (`SEEDED_RESIDENTS=10/10`) and debug APK on Android (no iOS device tested). Only pure-JS `<OwnerVerified />` placement changed in `RootNavigator.tsx` after the last `:app:assembleDebug` build; verified by `backendOtpAuthFlow.test.tsx` in Jest (`19/19` suites).

---

## 2. P1 — Forgot PIN Provider Abstraction

- **Defect:** `SecuritySettingsSection.tsx` and `AppLockScreen.tsx` hardcoded Firebase phone OTP, ignoring `EXPO_PUBLIC_AUTH_PROVIDER`. Additionally, `AppLockScreen` did not validate that a signed-in user or matching challenge existed before advancing after OTP confirmation.
- **Backend Contract Confirmed (`AuthController.java`):** Existing endpoints are `POST /auth/otp/request`, `POST /auth/otp/verify`, `POST /auth/firebase/verify`, and `POST /auth/logout`. No dedicated `/auth/pin/reset-otp` endpoint exists; no backend change was required or made.
- **Files Created / Modified:**
  - [pinRecoveryAuth.ts](file:///D:/DPG-Management-SaaS/mobile/src/services/pinRecoveryAuth.ts) *(new)* — routes through `isBackendOtpAuthEnabled()` (`EXPO_PUBLIC_AUTH_PROVIDER`), lazy-loads `./firebasePhoneAuth` only when Firebase is selected, normalizes 10-digit Indian phone numbers, enforces **both** `verifiedSession.user.id === currentUser.id` and normalized phone match (rejecting `currentUser === null` or any mismatch), maps errors with `mapBackendOtpError`, and revokes temporary verification refresh tokens via `logoutBackendSession` in `finally` to prevent orphaned refresh-session rows.
  - [SecuritySettingsSection.tsx](file:///D:/DPG-Management-SaaS/mobile/src/components/SecuritySettingsSection.tsx) — removed hardcoded Firebase imports and wired to `requestPinRecoveryOtp` / `verifyPinRecoveryOtp`.
  - [AppLockScreen.tsx](file:///D:/DPG-Management-SaaS/mobile/src/screens/auth/AppLockScreen.tsx) — removed hardcoded Firebase imports and wired to `requestPinRecoveryOtp` / `verifyPinRecoveryOtp`.
  - [pinRecoveryAuth.test.ts](file:///D:/DPG-Management-SaaS/mobile/__tests__/pinRecoveryAuth.test.ts) *(new)* — 7 unit tests.
  - [appSecurity.test.tsx](file:///D:/DPG-Management-SaaS/mobile/__tests__/appSecurity.test.tsx) — updated Forgot PIN test to supply a signed-in user mock and assert provider-aware `requestPinRecoveryOtp` / `verifyPinRecoveryOtp` calls (restoring spies in `finally`).
- **Tests & Actual Results:**
  - `pinRecoveryAuth.test.ts`: **`7/7 PASS`** — covers backend-only routing, Firebase-only routing, invalid OTP, expired OTP, cooldown error surfacing, cross-account user ID / phone mismatch rejection after verify, and pre-call phone mismatch rejection.
  - `appSecurity.test.tsx`: **`PASS`** (included in full `19/19` Jest run).
- **Limits:** Live SMS Firebase OTP was **not** sent (requires explicit user approval). Live device UI walkthrough of Forgot PIN inside `AppLockScreen` was **not** executed because App Lock was not enrolled on the physical phone test profile.

---

## 3. Security Setup Route (`SecuritySetupModal`)

- **Inspection Result:** Defined in [SecuritySetupModal.tsx](file:///D:/DPG-Management-SaaS/mobile/src/components/SecuritySetupModal.tsx) and registered in [RootNavigator.tsx](file:///D:/DPG-Management-SaaS/mobile/src/navigation/RootNavigator.tsx) (`Owner` branch only after the Phase 8 P0 navigation change; previously both branches). There are **zero callers** anywhere in `mobile/src` — it is an unwired/dead route.
- **Action Taken:** Left unchanged per instructions (no speculative product flow invented).
- **Recommendation:** Remove both the `SecuritySetupModal` registration and component unless product explicitly requires a forced post-onboarding PIN/biometric setup screen.

---

## 4. Target API 36 & 16 KB Page Size Audit

### Current Native Inventory
- `expo`: `52.0.49` (16 Expo modules)
- `react-native`: `0.76.3`
- `@react-navigation/drawer`: `7.0.0`, `@react-navigation/native-stack`: `7.21.0`
- `react-native-screens`: `4.1.0`, `react-native-reanimated`: `3.16.7`, `react-native-gesture-handler`: `2.20.2`
- `@react-native-firebase/{app,auth,messaging}`: `22.4.0` (`firebase.bom 33.16.0`)
- `Gradle`: `8.10.2`, `AGP`: `8.6.0`, `Kotlin`: `1.9.24` (RN plugin) / `1.9.25` (`build.gradle`)
- `minSdkVersion`: `24`, `compileSdkVersion`: `35`, **`targetSdkVersion`: `34`**, **`ndkVersion`: `26.1.10909125`**

### Google Play Requirements (Official Policy)
- **Target API Level:** **API 36** required for new apps and app updates starting **August 31, 2026**.
- **16 KB Page Sizes:** Required for apps with native libraries targeting Android 15+ (full strict enforcement **February 1, 2027**, extension deadline **May 31, 2026**; NDK r28+ builds 16 KB-aligned by default).

### Static Alignment Results (`app-debug.apk`)
- **ZIP Alignment (`zipalign -c -P 16 -v 4`):** **PASS** (`Verification successful`).
- **ELF `LOAD` Segment Alignment (`llvm-readelf -l` on all 21 `lib/arm64-v8a/*.so`):** **FAIL — `1/21` aligned to 16 KB (`0x4000`), `20/21` aligned to 4 KB (`0x1000`).**
  - **PASS (`0x4000`):** `libandroidx.graphics.path.so`
  - **FAIL (`0x1000`):** `libappmodules.so`, `libc++_shared.so`, `libexpo-modules-core.so`, `libfbjni.so`, `libgesturehandler.so`, `libgifimage.so`, `libhermes.so`, `libhermestooling.so`, `libimagepipeline.so`, `libjsi.so`, `libnative-filters.so`, `libnative-imagetranscoder.so`, `libreact_codegen_*.so`, `libreactnative.so`, `libreanimated.so`, `librnscreens.so`, `libstatic-webp.so`, `libworklets.so`
- **Runtime 16 KB Verification:** **`BLOCKED`** — physical phone `ZA222NB83B` runs a 4 KB kernel; no 16 KB device or emulator image is available.

### Smallest Upgrade Plan (Awaiting Explicit Approval — NOT Executed)
1. **Stage 1:** Upgrade **Expo SDK 52 -> 53** (`RN 0.79`) via `npx expo install expo@^53.0.0 --fix` + `npx expo-doctor`; re-test TypeScript, Jest, and Android debug build.
2. **Stage 2:** Upgrade **Expo SDK 53 -> 54** (`RN 0.81`, target **API 36**, **NDK r28+** default 16 KB ELF alignment) via `npx expo install expo@^54.0.0 --fix` + `npx expo-doctor`.
3. **Post-Upgrade Verification Required:** Re-run `llvm-readelf -l` + `zipalign -P 16`, repeat **Task 1 (20/20 Tenant logout + Owner logout)**, repeat **Task 2 (Forgot PIN tests)**, run full regression, and verify runtime on a 16 KB device/emulator.
- **Key Risks:** `@react-native-firebase` v22 compatibility, `react-native-reanimated` / `react-native-screens` / `@react-navigation/drawer` Fabric behavior changes, Gradle/AGP/Kotlin plugin bumps, and potential `android/` prebuild diffs.
- **Rollback Plan:** Create a dedicated Git branch or commit snapshot **before** upgrading (only after user approves committing/branching), and revert to the pre-upgrade snapshot if any stage regresses.

---

## 5. Release Signing

- **Defect:** `release` build type previously used `signingConfig signingConfigs.debug`.
- **Key Search:** No existing upload or production keystore found in workspace or environment variables.
- **Fix in [build.gradle](file:///D:/DPG-Management-SaaS/mobile/android/app/build.gradle):**
  - Removed `signingConfig signingConfigs.debug` fallback from `buildTypes.release`.
  - Wired optional `signingConfigs.release` reading `GS_UPLOAD_STORE_FILE`, `GS_UPLOAD_STORE_PASSWORD`, `GS_UPLOAD_KEY_ALIAS`, and `GS_UPLOAD_KEY_PASSWORD` from untracked Gradle properties or environment variables.
  - Hooked `verifyReleaseSecurityConfig` into `preReleaseBuild` so any release build **fails fast** if the upload keystore is missing.
- **Action Required from User:** Generate a dedicated upload keystore (or configure EAS Credentials), store it **outside Git**, maintain an encrypted off-machine backup, and supply credentials only via CI secrets / untracked properties / env vars. Never commit or paste passwords/keystores.

---

## 6. Network Security & `allowBackup`

- **Files Modified:**
  - [AndroidManifest.xml](file:///D:/DPG-Management-SaaS/mobile/android/app/src/main/AndroidManifest.xml) (`main`): changed `android:usesCleartextTraffic="true"` -> **`"false"`** and `android:allowBackup="true"` -> **`"false"`**.
  - `mobile/android/app/src/debug/AndroidManifest.xml`: untouched (`usesCleartextTraffic="true"` kept so local dev/Metro works).
  - [build.gradle](file:///D:/DPG-Management-SaaS/mobile/android/app/build.gradle): `verifyReleaseSecurityConfig` (attached to `preReleaseBuild`) fails release builds if `EXPO_PUBLIC_API_BASE_URL` is missing, does not start with `https://`, or references `localhost`, `127.0.0.1`, `10.0.2.2`, or `[::1]`.
- **Verification:**
  - `:app:verifyReleaseSecurityConfig`: **Exit `1` (fail-fast confirmed)** when keystore and production HTTPS API URL are absent.
  - Merged debug manifest verified: `android:allowBackup="false"`, `android:usesCleartextTraffic="true"`.
- **Notes on Sensitive Data:** Setting `allowBackup="false"` prevents Android Auto Backup from exporting app preferences/cached data; auth tokens/PIN metadata remain protected via app secure storage.

---

## 7. Automated Verification Results

| Check | Command / Scope | Result | Details |
| --- | --- | --- | --- |
| TypeScript | `npm.cmd run typecheck` | **PASS** | Exit `0` |
| Jest Unit & Flow Suite | `npm.cmd test -- --runInBand` | **PASS** | **`19/19` suites, `111/111` tests, `0` failed, `0` skipped (`52.776s`)** |
| Android Debug Build | `:app:assembleDebug --offline --max-workers=2 --no-daemon` | **PASS** | `BUILD SUCCESSFUL in 2m 6s` (`647` tasks: `44` executed, `603` up-to-date) |
| Release Security Guard | `:app:verifyReleaseSecurityConfig` | **PASS (fail-fast)** | Exit `1` as intended when keystore/HTTPS URL missing |
| Merged Debug Manifest | Manifest attribute inspection | **PASS** | `allowBackup="false"`, `usesCleartextTraffic="true"` |
| Device Logout Regression | `ZA222NB83B` (`task-937`, `task-959`, `task-963`) | **PASS** | `10/10` Drawer, `10/10` Profile Sheet, Owner login/dashboard/logout, Back safe, `0` crash hits |
| Hermes Release Export | Windows local `hermesc.exe` | **BLOCKED** | Blocked by Windows Code Integrity Event `3077` (not bypassed; requires Linux CI or approved EAS Cloud Build) |
| 16 KB Runtime Test | Android 16 KB kernel | **BLOCKED** | Physical phone `ZA222NB83B` is 4 KB kernel |

---

## 8. Remaining Release Blockers & Open Decisions

### Play Store Release Blockers
1. **`targetSdkVersion = 34`** (must be **API 36** for Google Play as of Aug 31, 2026).
2. **16 KB ELF page alignment:** `20/21` `lib/arm64-v8a/*.so` aligned to `0x1000` (4 KB) under `NDK 26.1.10909125` / `RN 0.76.3`; **runtime 16 KB check BLOCKED**. Requires approval for Expo SDK 52 -> 53 -> 54 upgrade.
3. **No upload keystore** (user must create/back up upload key or approve EAS Credentials; debug fallback disabled).
4. **Hermes release export** blocked locally by Windows Code Integrity Event `3077` (needs Linux CI or approved EAS Cloud Build).
5. **Production HTTPS `EXPO_PUBLIC_API_BASE_URL`** not yet supplied (release guard enforces it).
6. **`abiFilters 'arm64-v8a'`** hardcoded in `mobile/android/app/build.gradle:40` / `gradle.properties:31` for dev builds (confirm ABI matrix before Play Store AAB).
7. **Live Forgot PIN verification** on device (App Lock enrolled) and live Firebase SMS OTP verification (with approval) not yet executed.

### Open Decisions Carried from Phase 7
- `kendra-brand.png` contrast on indigo header (`NEEDS DESIGN CONFIRMATION`).
- Shared splash screen branding before portal selection.
- Owner Stitch archive & 6 contract-blocked Stitch references (`15, 21, 27, 37, 41, 44`).
- `SecuritySetupModal` dead route (remove vs wire into onboarding).
- Backend semantics check: `activeBookings: 0` when `noticeGivenCount: 1`.

---

## 9. Final Verdict

**Verdict: `HOLD`**

- **Critical Fixes Completed:** Both **P0 (Tenant logout crash)** and **P1 (Forgot PIN hardcoded Firebase provider + missing cross-account check)** are fixed in code, passing `typecheck` and `19/19` (`111/111`) Jest tests, and P0 is verified **`20/20` on `ZA222NB83B` (+ Owner logout)**. Release signing fallback is removed, `usesCleartextTraffic="false"` and `allowBackup="false"` are applied to `main`, and the `verifyReleaseSecurityConfig` guard fails fast.
- **Why `HOLD`:** Play Store submission and production release remain blocked by **API 36 / 16 KB ELF alignment (`20/21` 4 KB)**, **missing upload keystore**, **Windows Hermes Event 3077**, **unset production HTTPS API URL**, **`abiFilters 'arm64-v8a'`**, and **unrun live App-Lock Forgot-PIN / 16 KB runtime checks**. Do **not** submit to Play Store yet.
