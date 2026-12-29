# Phase 9B — Expo SDK 53 Mandatory Checkpoint

**Date:** 2026-12-23  
**Result:** **`PASS` (proceeding to Expo SDK 54)**  
**Recoverable SDK 53 Backup:** `D:\GrihaSutra-Backups\Phase9-SDK53-20261223-201433` (`166` files, **`0` SHA-256 mismatches**)  
**Device:** Physical `motorola_edge_50_fusion` (`ZA222NB83B`, `4096`-byte kernel)

---

## 1. Installed Versions (SDK 53)

| Component | SDK 52 | SDK 53 Verified |
| --- | --- | --- |
| `expo` | `52.0.49` | `~53.0.27` |
| `react` | `18.3.1` | `19.0.0` |
| `react-native` | `0.76.3` | `0.79.6` |
| `react-test-renderer` | `18.3.1` | `19.0.0` |
| `@types/react` | `18.3.31` | `~19.0.10` |
| `jest-expo` | `52.0.6` | `~53.0.14` |
| `typescript` | `5.9.3` | `~5.8.3` |
| `react-native-gesture-handler` | `2.20.2` | `~2.24.0` |
| `react-native-reanimated` | `3.16.7` | `~3.17.4` |
| `react-native-safe-area-context` | `4.12.0` | `5.4.0` |
| `react-native-screens` | `4.1.0` | `~4.11.1` |
| `react-native-svg` | `15.8.0` | `15.11.2` |
| `@react-native-firebase/{app,auth,messaging}` | `22.4.0` | `22.4.0` (`firebase.bom 33.16.0`) |
| `Gradle` | `8.10.2` | `8.13` |
| `AGP` | `8.6.0` | `8.8.2` |
| `Kotlin` | `1.9.25` | `2.0.21` |
| `NDK` | `26.1.10909125` | `27.1.12297006` (`D:\Android\ndk\27.1.12297006` via junction) |
| `compileSdk` / `targetSdk` | `35` / `34` | `35` / `35` |
| `New Architecture` / `Hermes` | `true` / `true` | `true` / `true` |

---

## 2. Files Changed in Phase 9B

- `mobile/package.json` & regenerated `mobile/package-lock.json` (zero `--force` / `--legacy-peer-deps`; prior lockfile saved to `D:\GrihaSutra-Backups\package-lock.sdk52.bak`).
- `mobile/android/gradle/wrapper/gradle-wrapper.properties` (`gradle-8.13-bin.zip`).
- `mobile/android/settings.gradle` (`expo-autolinking-settings`).
- `mobile/android/build.gradle` (`expo-root-project`, preserving `com.google.gms:google-services:4.4.1`).
- `mobile/android/app/build.gradle` (`expoLibs.versions.fresco.get()`, preserving Phase 8 signing & `verifyReleaseSecurityConfig`).
- `mobile/__tests__/androidPdfDownloader.test.ts` (TS 5.8 `ArrayBuffer` slice typing).
- `mobile/src/context/PortalDataContext.tsx` (React 19 `useRef<string | undefined>(undefined)`).
- `mobile/src/navigation/RootNavigator.tsx` (`NavigatorScreenParams<AuthStackParamList> | undefined` for `RootRoutes.Auth`).
- `mobile/jest.setup.ts` (RN 0.79 ESM default export mock for `AppState`).
- `scripts/verify-android-16kb.ps1` *(new reusable 16 KB audit script)*.

---

## 3. Mandatory Checkpoint Results

| Check | Result | Evidence |
| --- | --- | --- |
| `npx.cmd expo install --check` | **PASS** | `Dependencies are up to date` (exit `0`) |
| `npx.cmd expo-doctor` | **`17/18` PASS** | Only expected non-CNG notice (`mobile/android/` present) |
| `npx.cmd expo config --type public` | **PASS** | `sdkVersion: '53.0.0'`, `newArchEnabled: true`, `@react-native-firebase/app` active |
| `npm.cmd run typecheck` | **PASS** | Exit `0` |
| `npm.cmd test -- --runInBand` | **PASS** | **`19/19` suites, `111/111` tests, `0` failed, `0` skipped (`39.654s`)** |
| `:app:assembleDebug` | **PASS** | `BUILD SUCCESSFUL in 17m 16s` (`65,760,945` bytes, `targetSdkVersion=35`, `allowBackup=false`) |
| `:app:verifyReleaseSecurityConfig` | **PASS (fail-fast)** | Exit `1` (debug signing fallback disabled) |
| Metro bundle (SDK 53) | **PASS** | `1642 modules`, `0` bundling errors |
| `verify-android-16kb.ps1` | **PASS** | **`ZIP_ALIGN_P16=PASS`, `arm64-v8a => 20/20 PASS (0 FAIL)`** (`0x4000`, `p_offset ≡ p_vaddr mod 16384`) |
| Owner Login / Dashboard / Logout (`ZA222NB83B`) | **PASS** | `sdk53_owner.png`, `SDK53_OWNER_LOGOUT_OK=True` |
| Tenant Home / Drawer Logout / Profile Logout (`ZA222NB83B`) | **PASS** | `sdk53_tenant_home_ok.png`, `SDK53_TENANT_HOME_OK=True`, `SDK53_TENANT_DRAWER_LOGOUT_OK=True`, `SDK53_TENANT_PROFILE_LOGOUT_OK=True` |
| Back safety & Fabric crash scan | **PASS** | `SDK53_BACK_SAFE=True`, **`SDK53_CRASH_HITS=0`** (`sdk53_tenant_verified.log`) |

---

## 4. Notable Observations / Risks Carried to SDK 54

- Low `C:` disk space (`4.35 GB` free) resolved for NDK by installing `27.1.12297006` on `D:\Android\ndk\27.1.12297006` via junction; monitor `C:` before `android-36` platform download.
- `BottomTabView` emits React 19 `act(...)` console warnings in Jest tests (non-failing).
- Pre-existing visual asset note observed on Tenant OTP (`sdk53_tenant.png`): light wordmark contrast on light canvas (carried as open design item — do **not** edit brand assets).
- Unrelated `403` guard confirmed working on unactivated Resident OTP (`sdk53_tenant_home.png`).
