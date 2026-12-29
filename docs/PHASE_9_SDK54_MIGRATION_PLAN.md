# Phase 9 — Expo SDK 54 Migration Plan

**Date:** 2026-12-23  
**Project:** `D:\DPG-Management-SaaS\mobile`  
**Prerequisite:** SDK 53 mandatory checkpoint complete (verified backup `D:\GrihaSutra-Backups\Phase9-SDK53-20261223-201433`).  
**Workflow Type:** Maintained native Android directory (`mobile/android/`, **do NOT run `expo prebuild --clean`**).

---

## 1. Compatibility Matrix (SDK 53 → SDK 54 Target)

| Component | SDK 53 Current | SDK 54 Target | Source / Notes |
| --- | --- | --- | --- |
| `expo` | `~53.0.27` | `~54.0.0` (latest `54.x`) | Expo SDK 54 stable release |
| `react` | `19.0.0` | `19.1.0` | `bundledNativeModules.json` (`sdk-54`) |
| `react-native` | `0.79.6` | `0.81.5` | `bundledNativeModules.json` (`sdk-54`) |
| `react-test-renderer` | `19.0.0` | `19.1.0` | Matches React 19.1 |
| `@types/react` | `~19.0.10` | `~19.1.10` | Matches React 19.1 |
| `jest-expo` | `~53.0.14` | `~54.0.18` | `bundledNativeModules.json` (`sdk-54`) |
| `@expo/vector-icons` | `^14.0.4` | `^15.0.3` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-asset` | `~11.1.7` | `~12.0.14` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-constants` | `~17.1.8` | `~18.0.14` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-crypto` | `~14.1.5` | `~15.0.9` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-dev-client` | `~5.2.4` | `~6.0.21` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-file-system` | `~18.1.11` | `~19.0.24` | **Breaking:** update `pdfDownloader.ts` import to `expo-file-system/legacy` |
| `expo-font` | `~13.3.2` | `~14.0.12` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-intent-launcher` | `~12.1.5` | `~13.0.8` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-local-authentication` | `~16.0.5` | `~17.0.9` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-print` | `~14.1.4` | `~15.0.8` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-secure-store` | `~14.2.4` | `~15.0.8` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-sharing` | `~13.1.5` | `~14.0.8` | `bundledNativeModules.json` (`sdk-54`) |
| `expo-status-bar` | `~2.2.3` | `~3.0.9` | `bundledNativeModules.json` (`sdk-54`) |
| `react-native-gesture-handler` | `~2.24.0` | `~2.28.0` | `bundledNativeModules.json` (`sdk-54`) |
| `react-native-reanimated` | `~3.17.4` | `~4.1.1` | Major bump (v3 → v4); requires `react-native-worklets@0.5.1` |
| `react-native-worklets` | *(none)* | `0.5.1` | Required peer of Reanimated 4.1 (`sdk-54`) |
| `react-native-safe-area-context` | `5.4.0` | `~5.6.0` | `bundledNativeModules.json` (`sdk-54`) |
| `react-native-screens` | `~4.11.1` | `~4.16.0` | `bundledNativeModules.json` (`sdk-54`) |
| `react-native-svg` | `15.11.2` | `15.12.1` | `bundledNativeModules.json` (`sdk-54`) |
| `@react-native-firebase/*` | `22.4.0` | `22.4.0` (verify) | Check config plugin & compileSdk/targetSdk 36 compatibility |
| Gradle Wrapper | `8.13-bin` | `8.14.3-bin` | `sdk-54` bare template |
| `compileSdk` / `targetSdk` | `35` / `35` | **`36` / `36`** | Android 16 / API 36 (Google Play compliant) |
| `NDK` | `27.1.12297006` | `27.1.12297006` (verify RN 0.81 TOML) | Already 20/20 16 KB-aligned on SDK 53! |
| `MainApplication.kt` | `SoLoader.init` + `load()` | `loadReactNative(this)` + `ReleaseLevel` | `sdk-54` bare template |
| `gradle.properties` | No `edgeToEdgeEnabled` | `edgeToEdgeEnabled=true` | Mandatory in SDK 54 / API 36 |
| `app/build.gradle` | Standard `defaultConfig` | Add `REACT_NATIVE_RELEASE_LEVEL` `buildConfigField` | Keep Phase 8 signing & `verifyReleaseSecurityConfig`! |

---

## 2. Key Breaking Changes & Mitigations

1. **`expo-file-system` v19 (`~19.0.24`):**
   - Only `mobile/src/utils/pdfDownloader.ts` imports `expo-file-system` (uses `documentDirectory`, `cacheDirectory`, `getInfoAsync`, `makeDirectoryAsync`, `deleteAsync`, `writeAsStringAsync`, `getContentUriAsync`, `EncodingType`, and `StorageAccessFramework`).
   - Mitigation: update import to `import * as FileSystem from 'expo-file-system/legacy';` (zero behavioral change, keeps `jest.setup.ts` mock aligned by mocking `expo-file-system/legacy` too!).
2. **`react-native-reanimated` v4 (`~4.1.1`) + `react-native-worklets` (`0.5.1`):**
   - Only `mobile/src/screens/auth/SplashScreen.tsx` imports `react-native-reanimated`.
   - `babel-preset-expo` in SDK 54 auto-configures the worklets Babel plugin — remove the redundant `['react-native-reanimated/plugin', ...]` entry from `babel.config.js` so Reanimated 4 does not conflict.
   - Verify `jest.setup.ts` `react-native-reanimated` mock works with Reanimated 4.1 (`react-native-worklets` mock if needed).
3. **Android 16 / API 36 mandatory edge-to-edge:**
   - Set `edgeToEdgeEnabled=true` in `mobile/android/gradle.properties`.
   - Verify safe-area insets on Owner & Tenant headers, tab bars, drawers, and keyboard handling.
   - Note: `android-36` platform is **not** pre-installed locally; Gradle will auto-download it (note `C:` has low free space — keep an eye on disk usage, put on `D:\` via junction if needed!).
4. **`MainApplication.kt` & `app/build.gradle` (RN 0.81):**
   - Apply `loadReactNative(this)` + `ReleaseLevel` in `MainApplication.kt` and `buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL", ...` in `app/build.gradle` while preserving all Phase 8 release signing and network security hardening.
5. **Phase 8 P0 Logout Crash & P1 Forgot PIN Regression:**
   - Re-verify `10/10` Tenant Drawer + `10/10` Tenant Profile Sheet + Owner login/logout + Back safety on `ZA222NB83B` with `logcat` check for `SurfaceMountingManager.removeViewAt`.

---

## 3. Non-Destructive Rollback Strategy

- Restore from `D:\GrihaSutra-Backups\Phase9-SDK53-20261223-201433\mobile\` (or baseline `D:\GrihaSutra-Backups\Phase9-20261223-190328\repo\mobile\`), reinstall via `npm.cmd ci`, and verify SHA-256 hashes. Never run destructive Git commands.

---

## 4. Official Sources

- Expo SDK 54 Release Notes: https://expo.dev/changelog/sdk-54
- Expo SDK 54 `bundledNativeModules.json`: https://raw.githubusercontent.com/expo/expo/sdk-54/packages/expo/bundledNativeModules.json
- Expo SDK 54 bare template: https://github.com/expo/expo/tree/sdk-54/templates/expo-template-bare-minimum
- Expo `react-native-reanimated` v54 docs: https://docs.expo.dev/versions/v54.0.0/sdk/reanimated/
- Android 16 KB page sizes: https://developer.android.com/guide/practices/page-sizes
