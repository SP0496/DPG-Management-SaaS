# Phase 9D — Android API 36 Compatibility Report

**Date:** 2026-12-24  
**Project:** `D:\DPG-Management-SaaS\mobile`  
**Previous Target:** `compileSdk = 35`, `targetSdk = 34`, `ndkVersion = 26.1.10909125`  
**Current Target (Verified by Gradle `[ExpoRootProject]`):**
- `buildToolsVersion`: **`36.0.0`**
- `minSdkVersion`: **`24`** *(preserved — not bumped)*
- `compileSdkVersion`: **`36`** (`D:\Android\platforms\android-36` linked to `Sdk\platforms\android-36`, `Android SDK Platform 16`, `ExtensionLevel=17`)
- `targetSdkVersion`: **`36`** *(verified in merged debug manifest: `android:targetSdkVersion="36"`)*
- `ndkVersion`: **`27.1.12297006`** (`D:\Android\ndk\27.1.12297006` linked to `Sdk\ndk\27.1.12297006`)
- `Gradle`: **`8.14.3`**, `AGP`: **`8.11.0`**, `Kotlin`: **`2.1.20`**, `KSP`: **`2.1.20-2.0.1`**, `JDK`: **`17.0.21`**

---

## 1. API 36 Configuration Sources

- **Toolchain defaults:** Provided centrally by `expo-root-project` (SDK 54) and `react-native/gradle/libs.versions.toml` (`0.81.5`). No hardcoded `targetSdkVersion = 34` overrides remain.
- **Firebase modules:** `@react-native-firebase/{app,auth,messaging}` `22.4.0` all reported `android.compileSdk using custom value: 36`, `android.targetSdk using custom value: 36`, `android.minSdk using custom value: 24`.
- **Merged Debug Manifest (`processDebugMainManifest`):**
  - `android:targetSdkVersion="36"`
  - `android:allowBackup="false"`
  - `android:usesCleartextTraffic="true"` (debug source set only; `main` manifest enforces `"false"`).

---

## 2. Android 16 / API 36 Behavior Review

| Area | Configuration / Code Status | Verification Status |
| --- | --- | --- |
| **Mandatory Edge-to-Edge** | `edgeToEdgeEnabled=true` added to `mobile/android/gradle.properties`; `AppScreen`, `OwnerWorkspace`, `OwnerNavigator`, `ResidentDrawerContent`, `ResidentTabNavigator` all use `react-native-safe-area-context` (`~5.6.0`). | Static **PASS**; visual device check **BLOCKED** (phone disconnected) |
| **System Bars & Safe Areas** | `StatusBar` / `expo-status-bar ~3.0.9` + `SafeAreaView` / `useSafeAreaInsets` maintained across both portals. | Static **PASS**; visual check **BLOCKED** (phone disconnected) |
| **Keyboard & Window Resizing** | `MainActivity` retains `android:windowSoftInputMode="adjustResize"` in `AndroidManifest.xml`. | Static **PASS**; device keyboard check **BLOCKED** (phone disconnected) |
| **Back Navigation** | Predictive back stays opt-out by default in SDK 54 (`android.predictiveBackGestureEnabled` unset); `MainActivity.invokeDefaultOnBackPressed()` preserved. | Static **PASS**; device Back check **BLOCKED** |
| **Screen Orientation & Resizing** | `android:screenOrientation="portrait"` preserved in `AndroidManifest.xml` (note: Android 16 ignores orientation restrictions on large screens `>= 600dp` — verify tablet/foldable behavior separately if targeted). | Static **PASS** (phone portrait); large-screen **NOT RUN** |
| **Permissions & Notifications** | `POST_NOTIFICATIONS` declared; `@react-native-firebase/messaging 22.4.0` compiles cleanly against API 36. | Build **PASS**; live push test **NOT RUN** |
| **Deep Links** | `com.pgmanagement.saas` intent filter + `authLinking` intact (typed `NavigatorScreenParams<AuthStackParamList>`). | Static **PASS** |
| **Secure Storage & Local Auth** | `expo-secure-store ~15.0.8`, `expo-local-authentication ~17.0.9`, `expo-crypto ~15.0.9` compile cleanly against API 36. | Jest **PASS**; device runtime **BLOCKED** |
| **PDF Downloads / SAF** | `pdfDownloader.ts` uses `expo-file-system/legacy` (`~19.0.24`), `expo-print ~15.0.8`, `expo-sharing ~14.0.8`, `expo-intent-launcher ~13.0.8`. | Jest **PASS**; device SAF check **BLOCKED** |

---

## 3. Verdict (API 36)

- **Build & Target Compliance:** **`PASS`** (`compileSdk 36`, `targetSdk 36`, `buildTools 36.0.0`, `edgeToEdgeEnabled=true`, zero API 36 compile errors across all Expo and Firebase modules).
- **On-Device Visual/Behavior Check:** **`BLOCKED`** pending reconnection of `ZA222NB83B`.
