# Phase 9 — Expo SDK 53 Migration Plan

**Date:** 2026-12-23  
**Project:** `D:\DPG-Management-SaaS\mobile`  
**Workflow Type:** Maintained native Android directory (`mobile/android/` tracked in Git, 30 files; **do NOT run `expo prebuild --clean`**)  
**Baseline Branch / HEAD:** `main` @ `aba3e6efb89f8f69a1672bd7573e8b5105e7af70` (`225` `git status -s` entries; `166` tracked modified, `1143` untracked files; `0` staged)  
**Verified External Backup:** `D:\GrihaSutra-Backups\Phase9-20261223-190328` (`1,647` files, `20/20` SHA-256 verified, Git state patches saved)

---

## 1. Compatibility Matrix (SDK 52 Baseline → SDK 53 Target)

| Component | Current (SDK 52) | Target (SDK 53) | Source / Notes |
| --- | --- | --- | --- |
| `expo` | `52.0.49` | `~53.0.27` | Expo SDK 53 stable release |
| `react` | `18.3.1` | `19.0.0` | `bundledNativeModules.json` (`sdk-53`) |
| `react-native` | `0.76.3` | `0.79.6` | `bundledNativeModules.json` (`sdk-53`) |
| `react-test-renderer` | `18.3.1` | `19.0.0` | Must match React 19 (note peer check with `@testing-library/react-native`) |
| `@types/react` | `18.3.31` | `~19.0.10` | Matches React 19 |
| `jest-expo` | `52.0.6` | `~53.0.14` | `bundledNativeModules.json` (`sdk-53`) |
| `@expo/vector-icons` | `14.1.0` | `^14.1.0` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-asset` | `11.0.5` | `~11.1.7` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-constants` | `17.0.8` | `~17.1.8` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-crypto` | `14.0.2` | `~14.1.5` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-dev-client` | `5.0.20` | `~5.2.4` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-file-system` | `18.0.12` | `~18.1.11` | Still v18 legacy API (v19 split is in SDK 54) |
| `expo-font` | `13.0.4` | `~13.3.2` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-intent-launcher` | `12.0.2` | `~12.1.5` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-local-authentication` | `15.0.2` | `~16.0.5` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-print` | `14.0.3` | `~14.1.4` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-secure-store` | `14.0.1` | `~14.2.4` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-sharing` | `13.0.1` | `~13.1.5` | `bundledNativeModules.json` (`sdk-53`) |
| `expo-status-bar` | `2.0.1` | `~2.2.3` | `bundledNativeModules.json` (`sdk-53`) |
| `react-native-gesture-handler` | `2.20.2` | `~2.24.0` | `bundledNativeModules.json` (`sdk-53`) |
| `react-native-reanimated` | `3.16.7` | `~3.17.4` | Still 3.x; `babel.config.js` plugin stays compatible |
| `react-native-safe-area-context` | `4.12.0` | `5.4.0` | Major bump (v4 → v5); check `AppScreen`/`OwnerWorkspace`/`ResidentDrawerContent` |
| `react-native-screens` | `4.1.0` | `~4.11.1` | Re-test Phase 8 P0 logout crash! |
| `react-native-svg` | `15.8.0` | `15.11.2` | `bundledNativeModules.json` (`sdk-53`) |
| `@react-native-firebase/*` | `22.4.0` | `22.4.0` (keep) | Compatible with SDK 53 modular API; monitor Metro `exports` resolution |
| Gradle Wrapper | `8.10.2-all` | `8.13-bin` | `sdk-53` bare template |
| `android/settings.gradle` | Legacy `useExpoModules()` | `expo-autolinking-settings` | `sdk-53` bare template |
| `android/build.gradle` | Inline `ext {}` | `apply plugin: "expo-root-project"` | `sdk-53` bare template (keep `google-services:4.4.1`) |
| `android/app/build.gradle` | `reactAndroidLibs.versions.fresco` | `expoLibs.versions.fresco` | Keep Phase 8 signing & `verifyReleaseSecurityConfig`! |
| New Architecture (`newArchEnabled`) | `true` | `true` (default) | Preserved |
| Hermes (`hermesEnabled`) | `true` | `true` | Preserved |
| JDK | `17.0.21` (Temurin) | `17.0.21` | Supported |

---

## 2. Pre-Existing Baseline Results (Before Any SDK 53 Edits)

- `npm.cmd run typecheck`: **PASS** (exit `0`)
- `npm.cmd test -- --runInBand`: **PASS** (`19/19` suites, `111/111` tests, Phase 8 verified on identical source)
- `:app:assembleDebug`: **PASS** (`BUILD SUCCESSFUL in 2m 6s`, Phase 8 verified)
- `npx.cmd expo install --check`: **FAIL (exit `1`)** — 3 pre-existing SDK 52 mismatches:
  - `@expo/vector-icons@14.1.0` (expected `~14.0.4`)
  - `react-native@0.76.3` (expected `0.76.9`)
  - `react-native-screens@4.1.0` (expected `~4.4.0`)
- `npx.cmd expo-doctor`: **16/18 passed (exit `1`)** — 2 pre-existing warnings:
  - Non-CNG warning (tracked `mobile/android/` exists alongside `app.config.ts`).
  - The 3 dependency mismatches above.

---

## 3. Breaking Changes & Critical Risks

1. **React 18 → React 19 (`19.0.0`)**
   - `@types/react` moves to v19; strict TypeScript may flag `RefObject`, `JSX.Element`, or callback return types.
   - `@testing-library/react-native@12.9.0` peer dependency check with React 19 / `react-test-renderer@19.0.0` (do **not** use `--force` or `--legacy-peer-deps`; upgrade `@testing-library/react-native` to v13 only if required by peer resolution).
2. **Metro `package.json:exports` enabled by default (RN 0.79)**
   - `@react-native-firebase` v22 and `lucide-react-native` may hit resolution warnings or errors. Inspect actual Metro/Jest behavior; keep `metro.config.js` clean and avoid blindly disabling `unstable_enablePackageExports` unless proven necessary.
3. **Maintained Native Android Files (`mobile/android/`)**
   - Must apply SDK 53 template updates (`gradle-wrapper.properties`, `settings.gradle`, `build.gradle`, `app/build.gradle`) **manually in place** while preserving:
     - `com.google.gms:google-services:4.4.1` and `apply plugin: 'com.google.gms.google-services'`
     - `abiFilters 'arm64-v8a'` (tracked for review before release)
     - Phase 8 `signingConfigs.release` (no debug fallback!)
     - Phase 8 `verifyReleaseSecurityConfig` hooked to `preReleaseBuild`
     - Phase 8 `AndroidManifest.xml` (`usesCleartextTraffic="false"`, `allowBackup="false"`) and `debug/AndroidManifest.xml` (`usesCleartextTraffic="true"`)
     - `styles.xml` (`statusBarColor`)
4. **Re-verify Phase 8 P0 Tenant Logout Crash**
   - `react-native-screens` jumps `4.1.0 → ~4.11.1`, `@react-navigation/drawer` stays `7.0.0`, `react-native` jumps `0.76.3 → 0.79.6`. Must re-test Owner & Tenant logout on `ZA222NB83B` (`SurfaceMountingManager.removeViewAt` = `0` hits).
5. **Android `edge-to-edge`**
   - In SDK 53, existing bare projects keep `edge-to-edge` disabled by default (mandatory transition occurs in SDK 54 / API 36).

---

## 4. Migration Sequence

1. Upgrade `expo@^53.0.0` and run `npx.cmd expo install --fix` (targeting SDK 53 packages, no `--force` / `--legacy-peer-deps`).
2. Update `react-test-renderer@19.0.0`, `@types/react@~19.0.10`, and (if needed for React 19 peer deps) `@testing-library/react-native`.
3. Update `mobile/android/gradle/wrapper/gradle-wrapper.properties` → `gradle-8.13-bin.zip`.
4. Update `mobile/android/settings.gradle` → `expo-autolinking-settings` template.
5. Update `mobile/android/build.gradle` → `expo-root-project` plugin (preserving `google-services:4.4.1`).
6. Update `mobile/android/app/build.gradle` → `expoLibs.versions.fresco.get()` (preserving all Phase 8 security/signing blocks).
7. Run **SDK 53 mandatory checkpoint**: `expo install --check`, `expo-doctor`, `expo config --type public`, `typecheck`, full Jest suite, `:app:assembleDebug`, merged manifest inspection, and physical-device `ZA222NB83B` Owner/Tenant login+logout & Fabric crash regression.
8. Save verified external SDK 53 backup checkpoint under `D:\GrihaSutra-Backups\Phase9-SDK53-<timestamp>\` and write `docs/PHASE_9_SDK53_CHECKPOINT.md`.

---

## 5. Non-Destructive Rollback Strategy

- **Never** run `git reset --hard`, `git clean`, `git restore`, or `git checkout -- .`.
- To roll back SDK 53 changes: restore specific modified files from `D:\GrihaSutra-Backups\Phase9-20261223-190328\repo\` (verifying SHA-256 against `git-state\sha256_verify.txt`) and reinstall `node_modules` from the restored `mobile/package-lock.json` via `npm.cmd ci`.

---

## 6. Official Sources

- Expo SDK 53 Release Notes: https://expo.dev/changelog/sdk-53
- Expo SDK Upgrade Walkthrough: https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/
- Expo Native Project Upgrade Helper: https://docs.expo.dev/bare/upgrade
- Expo SDK 53 `bundledNativeModules.json`: https://raw.githubusercontent.com/expo/expo/sdk-53/packages/expo/bundledNativeModules.json
- Expo SDK 53 bare template: https://github.com/expo/expo/tree/sdk-53/templates/expo-template-bare-minimum
- Android 16 KB page sizes: https://developer.android.com/guide/practices/page-sizes
- AGP 8.10 / 8.11 Release Notes: https://developer.android.com/build/releases/agp-8-11-0-release-notes
