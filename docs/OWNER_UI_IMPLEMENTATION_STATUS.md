# Kendra implementation checkpoint

54 HTML states and four image assets verified against the ZIP. No separate component sticker sheets shipped. See [audit](OWNER_UI_AUDIT.md). The design text uses Residents. The current brief overrides that with Tenants, retaining internal RESIDENT identifiers.

## Current handoff · 22 December 2026

The [screen inventory](OWNER_UI_AUDIT.md) lists all 52 applicable states and the 13 that were partial on resume. The counts reconcile to 45 Kendra, 7 shared and 2 Tenant-only references. Native visual verification is outstanding for all 52.

| Status | Count |
|---|---:|
| Not started | 0 |
| Partial | 0 |
| Implemented, not visually verified | 46 |
| Verified with native screenshot | 0 |
| Blocked | 6 |

Blocked rows 15, 21, 27, 37, 41 and 44 contain the supported parts of each workflow. A product or API decision is needed for the remaining parts. See the final column in the audit before expanding the backend scope.

**Hold release.** The [52-row audit and six contract decisions](OWNER_UI_AUDIT.md) supersede older visual estimates. All 46 implemented states are NOT VERIFIED. No MATCH, MINOR or MAJOR classifications and no native Kendra screenshots. Existing UI work remains intact.

1. Have the Windows administrator review the Hermes evidence below. Obtain an approved build environment and rerun the standard bytecode export.
2. Provide an approved Metro session from the current source and repeat Android QA against the isolated test profile. Use a compatible test emulator or explicitly authorize a dedicated ARM64 device first. Capture and review each row before sign-off.
3. Decide whether the six unsupported Stitch behaviors can be deferred. If mandatory, approve backend design and integration testing before scheduling release.
4. Check production signing separately. The local mobile/android/app/build.gradle release block currently selects signingConfigs.debug. Confirm that the release pipeline supplies an authorized release key and verify the resulting signed artifact. No release build, production signing or distribution was attempted.

This pass changed only the two owner UI docs, mobile/__tests__/ownerPortal.test.tsx (extended the existing room fixture and vacancy and city filter assertions) and backend/src/test/java/com/pgmanagement/saas/AutomatedRentBillingIntegrationTest.java (test chronology). No new runtime capabilities, financial calculations, login rules, database schema, API changes or Tenant Portal changes. No commit or push.
## Release checks on 22 December 2026

Branch `main` tracking `origin/main`, HEAD `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`. Initial short status contained 203 entries (133 modified, 22 deleted, 48 untracked, none staged). These are pre-existing changes. The checks use the working tree. No Git history or index operations.

| Command (mobile unless specified) | Result |
|---|---|
| `npm.cmd run typecheck` | Baseline passed. Final passed, exit 0. |
| `npm.cmd test -- --runInBand` | Baseline 91/91 across 17 suites. Final 91/91 in 17 suites, 0 skipped after extending property filter checks. React act warnings remain. |
| `.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1` in mobile/android | Passed in 2m. 39 executed and 608 up to date. |
| `npm.cmd run export:android -- --no-bytecode --max-workers 1 --output-dir "$env:TEMP\gs-release-js"` | Exit 0, 3.32 MB JavaScript. Diagnostic only. |
| `npm.cmd run export:android -- --max-workers 1 --output-dir "$env:TEMP\gs-release-hermes"` | Exit 1, `Error: spawn UNKNOWN` in directlyBuildHermesBundleAsync at exportHermes.ts:104. Code Integrity 3077. |
| `mvn.cmd -f backend/pom.xml test` from root | Initially 89/90, one failure and zero errors or skips. After correcting test timing, 90/90 passed with zero skips in 2m 27s on in-memory H2. |

## Regression coverage and limits

Before Maven, checked application-test.yml, profile annotations and datasource overrides. AbstractIntegrationTest uses H2 in memory (pg_test_db in PostgreSQL compatibility mode). Bed and invitation races use bed_race and invitation_race. DevOtpProductionIsolationTest explicitly substitutes H2 prod_isolation_test_db even under the prod profile. No datasource environment override was present. Observed JDBC URLs were in-memory H2. Flyway warned that H2 2.2.224 exceeds its tested 2.2.220. No live database or real account was used.

AutomatedRentBillingIntegrationTest initially failed at line 123 on overdueCount. On 22 December, the 10 December check-in yields a 13 December due date and five days of grace. Startup on the 22nd evaluated overdue and fees before the pending order existed. The test now runs startup as of check-in so the pending order precedes the separate overdue evaluation. All original assertions remain, including the pending protection, fee after resolution, idempotency and paid history. Production code is unchanged.

| Area | Evidence from the automated runs | Outstanding |
|---|---|---|
| Owner auth and logout | backendOtpAuthFlow, authFlow and OtpAuthenticationIntegrationTest cover registration, OTP, role routing, refresh, cancel/confirm logout and revocation | Real SMS, native back stack and cold start |
| Tenant regression | Resident invitation and OTP routing, residentPortal, ResidentPortalIntegrationTest, EndToEndTenantFlowIntegrationTest and verifiedRentPayment cover read-only views, complaints, invoices, proof and receipts | Native tenant navigation, independent device logout and payment app handoff |
| Navigation and property filtering | ownerRoomsNavigation, ownerPortal and OwnerPortalIntegrationTest cover tabs, property-scoped dashboard, search, vacancy and city filtering, no results and reset | Hardware Back and touch behavior |
| Rooms, beds and residents | ownerPortal, BedConcurrencyIntegrationTest, InvitationLifecycleIntegrationTest and ownerStay cover room and floor, assignment, invitation, occupancy and exit | Cross-device refresh |
| Payments and reports | ownerOperations, ownerPaymentHistory and VerifiedRentPaymentIntegrationTest cover retry, confirmed payments, reporting, filtering and PDF responses | Actual native PDF viewer, printing, sharing and report rendering |
| Settlements, checkout, pro-rated rent and deposits | ownerStay, RentBillingCalculatorTest, AutomatedRentBillingIntegrationTest and VerifiedRentPaymentIntegrationTest cover mid-month dates, protected paid history, credits, deductions and refundable portion | Real-device submission, six missing capabilities in the audit and production database behavior |

All requested categories have some automated coverage. No manual app journey or end-to-end emulator-to-Spring check passed this run. Component fixtures and isolated H2 requests cannot establish live connectivity or native appearance.

## Hermes evidence for the Windows administrator

The standard export above reached Node's compiler launch. Microsoft-Windows-CodeIntegrity/Operational event 3077 on 22 December 2026 at 19:43:52 IST, record 283643, identifies `node.exe` launching `D:\DPG-Management-SaaS\mobile\node_modules\react-native\sdks\hermesc\win64-bin\hermesc.exe`. Enforcement policy `VerifiedAndReputableDesktop`, GUID `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`, status `0xc0e90002`.

- Activity `41c88349-8bfa-0002-fb64-5743fa8bdd01` links 3033 (283641), 3089 (283642 and 283644, publisher Unknown, SignatureType and ValidatedSigningLevel both 0), 3077 and 3118 (283645). Get-AuthenticodeSignature returned NotSigned, no signer. Enabled AppLocker EXE and DLL and MSI and Script logs had zero matching hermesc events within five seconds either side.
- Code Integrity image SHA-256 `2FBB3008124F11EE80B3723EA4C09471EBA2F15A8D172B3022ACF88B62A687D4`. Flat SHA-256 in 3077 and 3118 matches Get-FileHash and the packaged file, `9D5EED04251DA04DF43FE7BB461CFA550CCE0A91D2B62DFCC90C65F753A973A7`.
- Installed React Native 0.76.3 matches mobile/package-lock.json. Verified cached npm registry react-native-0.76.3.tgz (24,409,864 bytes) against `sha512-0TUhgmlouRNf6yuDIIAdbQl0g1VsONgCMsLs7Et64hjj5VLMCA7np+4dMrZvGZ3wRNqzgeyT9oWJsUm49AcwSQ==`. Compared all 3,845 regular tar entries in memory against installed paths, zero mismatches. This establishes package consistency only.
- The enforced Windows policy denied this unsigned executable. Request administrator review of the exact artifact and an approved compatible signed toolchain or compliant build runner. Rerun the standard bytecode export there and validate its output before release. No reinstallation, alternate executable, protection change or exclusion was attempted.

## Debug APK and native checks

- Before the rebuild, aapt and the ZIP directory showed `mobile/android/app/build/outputs/apk/debug/app-debug.apk` (72,762,457 bytes, last written 21 December 2026 at 19:54:28 IST), debuggable `com.pgmanagement.saas`, version 1.0.0 (1), ARM64 only. After Gradle the size and timestamp remained the same. MainApplication.kt enables developer support in DEBUG and uses .expo/.virtual-metro-entry. The APK ships the Expo dev launcher bundle without an index.android.bundle. It requires current Metro.
- Initial `adb devices -l` was empty. One read-only, no-snapshot boot of KendraQA (API 37 x86_64 with arm64-v8a support, 780 x 1688 pixels). All targeted calls used `adb -s emulator-5582`. Console confirmed KendraQA, sys.boot_completed returned 1. Streamed install succeeded. Package manager confirmed primaryCpuAbi arm64-v8a, version 1.0.0 (1), min SDK 24 and target SDK 34.
- The local port was initially closed. Started a loopback-only Spring Boot test process using in-memory H2 pg_test_db. Host health succeeded. With a new reverse mapping from 8080 to 8083, emulator shell HTTP GET /api/v1/health returned HTTP 200, success true and status UP at 14:20:47 UTC. This tests the emulator transport separately from React Native. The temporary Spring process was stopped after the probe.
- Automatic approval review rejected the direct Expo CLI launch and the offline npm localhost attempt as blocked by policy. Port 8081 had no listener. Activity Manager reported Status ok, but AndroidRuntime recorded a fatal crash at 19:51:57 IST in MainApplication.kt:48 (PID 2651). SoLoaderDSONotFoundError could not load libreactnative.so. The APK contains the uncompressed 20,450,184-byte library only under lib/arm64-v8a and SoLoader searched the direct APK path lib/x86_64. This failure precedes JavaScript. ARM64 hardware behavior remains unknown. No Kendra screen could be compared or corrected. No physical phone was targeted.
- Diagnostic command in mobile/android `.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1 "-Pexpo.useLegacyPackaging=true"` passed in 2m 36s, 44 tasks executed, 603 up to date. This project option compresses JNI libraries for extraction. No Gradle files changed. Standard APK copy `%TEMP%\gs-standard-owner-debug.apk` SHA-256 `0DB2986ED6950897F0F9A538C9197CB4F462F313DE16AC8C85C6908B20BF3828`. Diagnostic APK `%TEMP%\gs-qa-legacy.apk` (33,689,321 bytes), SHA-256 `ABAD69C446A82980463F2FA6C182BC6F8117D962930A483819B596032FB26571`. The last generated app-debug.apk is the diagnostic variant. An ordinary build restores the standard packaging.
- On the same AVD the diagnostic install succeeded and am start -W reported a cold launch to expo.modules.devlauncher.launcher.DevLauncherActivity (23,052 ms). PID 4290 remained alive with no new fatal entry in the crash buffer at the last check. Pixel Launcher and System UI both reported unresponsive windows. The host has 7,876 MiB against the emulator's suggested 16,384 MiB. Console PNGs in %TEMP% (gs-qa-display, gs-qa-launch, gs-qa-development and gs-qa-final) are device diagnostics only. The emulator was shut down after one boot. Use a fresh install for the next read-only session.
- End status still had 133 modified, 22 deleted and 48 untracked entries. Scoped git diff --check on the two test files passed with line-ending warnings.

## Ignored QA files

All 34 paths below are relative to `mobile/.expo/kendra-check/`. Logical size 5,382,566,344 bytes. Windows GetCompressedFileSizeW sum 5,318,734,280 bytes. The earlier estimate of about 1 GB misses the nested Quick Boot memory image. These files may contain device state and should remain private.

The same disposition applies to every row. No active emulator or QEMU process was observed at final inventory. No open-handle audit was performed. Retain for now. Only after separate approval, verify the disposable KendraQA path and shutdown, preserve any needed diagnostics, then retire the disposable AVD as a unit. Leave personal virtual devices and SDK files intact. No cleanup performed.

| Relative path | Bytes | Windows storage bytes | Purpose |
|---|---:|---:|---|
| `boot.png` | 26,497 | 26,497 | Prior emulator display capture, no app evidence |
| `err` | 41 | 41 | Emulator stderr |
| `KendraQA.avd/bootcompleted.ini` | 0 | 0 | Boot marker |
| `KendraQA.avd/cache.img` | 69,206,016 | 5,373,952 | Cache partition |
| `KendraQA.avd/cache.img.qcow2` | 197,120 | 197,120 | Cache partition overlay |
| `KendraQA.avd/config.ini` | 1,419 | 1,419 | Device configuration |
| `KendraQA.avd/data/misc/pstore/pstore.bin` | 65,536 | 65,536 | Guest persistent crash log |
| `KendraQA.avd/emu-launch-params.txt` | 308 | 308 | Launch arguments |
| `KendraQA.avd/emulator-user.ini` | 119 | 119 | Emulator preferences |
| `KendraQA.avd/encryptionkey.img` | 18,874,368 | 18,874,368 | Virtual encryption partition |
| `KendraQA.avd/encryptionkey.img.qcow2` | 7,208,960 | 7,208,960 | Virtual encryption partition overlay |
| `KendraQA.avd/hardware-qemu.ini` | 4,522 | 4,522 | Virtual hardware configuration |
| `KendraQA.avd/initrd` | 1,641,784 | 1,641,784 | Boot ramdisk |
| `KendraQA.avd/modem_simulator/etc/modem_simulator/files/numeric_operator.xml` | 297 | 297 | Operator configuration |
| `KendraQA.avd/modem_simulator/iccprofile_for_carrierapitests.xml` | 16,537 | 16,537 | Simulated SIM profile |
| `KendraQA.avd/modem_simulator/iccprofile_for_sim0.xml` | 14,920 | 14,920 | Simulated SIM profile |
| `KendraQA.avd/modem_simulator/iccprofile_for_sim_tel_alaska.xml` | 14,474 | 14,474 | Simulated SIM profile |
| `KendraQA.avd/modem_simulator/modem_nvram.json` | 175 | 175 | Modem state |
| `KendraQA.avd/multiinstance.lock` | 0 | 0 | Instance coordination marker |
| `KendraQA.avd/netsim.ini` | 38 | 38 | Network simulator settings |
| `KendraQA.avd/qemu-version.txt` | 1 | 1 | QEMU version |
| `KendraQA.avd/quickbootChoice.ini` | 19 | 19 | Quick Boot preference |
| `KendraQA.avd/read-snapshot.txt` | 12 | 12 | Snapshot marker |
| `KendraQA.avd/snapshots/default_boot/ram.img` | 4,295,032,832 | 4,295,032,832 | Quick Boot guest memory |
| `KendraQA.avd/tmpAdbCmds/adbcommand33682796-d0cc-4acc-9c41-c07c9f0bb81e` | 181 | 181 | Emulator ADB command scratch file |
| `KendraQA.avd/tmpAdbCmds/adbcommand59fdd5e1-3dec-49fe-b441-2eb8222103e1` | 181 | 181 | Emulator ADB command scratch file |
| `KendraQA.avd/tmpAdbCmds/adbcommandabc972f1-1eed-416e-bec8-19b908f0d29d` | 181 | 181 | Emulator ADB command scratch file |
| `KendraQA.avd/tmpAdbCmds/adbcommandbb4fe766-92ed-4736-b7d9-fdbcd76e7e7a` | 181 | 181 | Emulator ADB command scratch file |
| `KendraQA.avd/tmpAdbCmds/adbcommandc9810365-3bd8-4f8b-915b-cb3a6bebc5e3` | 181 | 181 | Emulator ADB command scratch file |
| `KendraQA.avd/userdata-qemu.img` | 6,356,992 | 6,356,992 | Android userdata base |
| `KendraQA.avd/userdata-qemu.img.qcow2` | 983,891,968 | 983,891,968 | Android userdata base overlay |
| `KendraQA.avd/version_num.cache` | 10 | 10 | Version cache |
| `KendraQA.ini` | 113 | 113 | AVD registration |
| `log` | 10,361 | 10,361 | Emulator stdout |

## Android testing instructions

Use isolated H2 and a local test identity. The test profile uses test messaging providers. Keep it bound to loopback. Do not use the normal backend start script with a real database. In PowerShell run the verified command below, then check the log for profile test and jdbc:h2:mem:pg_test_db and verify http://127.0.0.1:8083/api/v1/health returns UP.

```powershell
Set-Location D:\DPG-Management-SaaS
mvn.cmd -o -f backend/pom.xml spring-boot:test-run "-Dspring-boot.run.main-class=com.pgmanagement.saas.Application" "-Dspring-boot.run.profiles=test" "-Dspring-boot.run.jvmArguments=-Xmx256m -XX:ActiveProcessorCount=2" "-Dspring-boot.run.arguments=--server.address=127.0.0.1 --server.port=8083 --spring.autoconfigure.exclude=org.springframework.boot.autoconfigure.data.redis.RedisAutoConfiguration"
```

In another terminal, run these checks and build the debug APK.

```powershell
Set-Location D:\DPG-Management-SaaS\mobile
npm.cmd run typecheck
npm.cmd test -- --runInBand
npm.cmd run export:android -- --max-workers 1 --output-dir "$env:TEMP\gs-owner-hermes"
npm.cmd run export:android -- --no-bytecode --max-workers 1 --output-dir "$env:TEMP\gs-owner-js"
Set-Location android
.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1
```

The standard export requires an approved compiler environment. The JavaScript-only export is diagnostic. The debug APK uses Metro. The project explicitly filters the APK to arm64-v8a in android/app/build.gradle. On KendraQA, append "-Pexpo.useLegacyPackaging=true" to the Gradle command above before installing. Use the standard build on authorized ARM64 hardware.

### Emulator or separately approved physical device

For KendraQA, boot the disposable emulator and verify the console name and serial before use. For physical hardware, an installation or update changes the target device. Obtain approval first. Use a dedicated test device with USB debugging already authorized and replace the placeholder with its exact serial. If a signing conflict occurs, stop and preserve the installed app and its data.

```powershell
Set-Location D:\DPG-Management-SaaS\mobile
$env:Path = "$env:LOCALAPPDATA\Android\Sdk\platform-tools;$env:Path"
adb.exe devices -l
$serial = '<approved Android serial>'
adb.exe -s $serial shell getprop ro.product.cpu.abilist
adb.exe -s $serial reverse --list
adb.exe -s $serial install -r .\android\app\build\outputs\apk\debug\app-debug.apk
adb.exe -s $serial reverse --no-rebind tcp:8080 tcp:8083
adb.exe -s $serial reverse --no-rebind tcp:8081 tcp:8081
$env:EXPO_PUBLIC_API_BASE_URL = 'http://127.0.0.1:8080/api/v1'
npm.cmd run start -- --dev-client --localhost --port 8081 --max-workers 1
```

Use only an environment approved to launch Metro. Confirm http://127.0.0.1:8081/status reports packager-status:running on the host. In the test device browser verify http://127.0.0.1:8080/api/v1/health returns UP. Stop on any conflict with an existing reverse mapping. Open the installed GrihaSutra development client and select the local Metro server. Use an authorized test account and isolated records. Never record live payments or remove real tenants during QA.

1. Check cold start, reduced motion, owner login, signup, invalid OTP, resend and restoration. Avoid capturing phone numbers, OTPs or credentials.
2. Test property switching, drawer badges, notifications and all tabs. Verify property details, edit and back, room creation, bed status, KYC and invitation.
3. Check invoices across pages, partial payments, failed saves, verification, receipts, complaints, reporting and settings. Cancel logout, then confirm it in a separate run.
4. Exercise notice review, calendar, actual checkout, deductions, additional dues, refunds and audit history. Confirm the bed stays occupied until physical checkout. Use approved test fixtures only.
5. Compare each audit row against its numbered reference at 390 × 844 dp, then 320, 360 and 430 dp on emulators. Check scroll end, large text, keyboard overlap, rotation, hardware Back and bottom inset. Use the device screenshot control or Android Studio emulator camera. Save as <reference>-<device>-<width>-<state>.png. Review all N1 dimensions in the audit, including loaded, empty, failure and retry states. Assign MATCH, MINOR, MAJOR or NOT VERIFIED with a reason. Recapture the same state after any fix. Do not mark a row verified until the screenshot has been reviewed.
6. With a test tenant, confirm invitation, OTP, intended portal, read-only room and property, invoices, complaints, sign-out and session separation. Stop Metro and the isolated test server after testing.
7. Remove only the reverse mappings created for the test, after verifying there were no pre-existing mappings on those ports.

## Historical batch results (superseded by release checks above)


Baseline on main with 202 existing status entries. npm.cmd run typecheck passed. npm.cmd test -- --runInBand passed 88/88 across 17 suites. All 54 filenames matched the ZIP. Original partial IDs 02, 03, 13, 15, 17, 18, 21, 22, 27, 37, 39, 41, 44.

- Batch 1 · 02, 03, 21, 22. Drawer count, full active property catalog for vacancy filtering, reminder interval and shared cancelable logout dialog. The three Coming Soon entries match reference 02. KYC and complaint switches have no contract. npm.cmd run typecheck passed, npm.cmd test -- --runInBand ownerPortal ownerRoomsNavigation backendOtpAuthFlow passed 8/8.

- Batch 2 · 13, 15, 17, 39. Added usePropertyRecords for full property snapshots across pages, filtered-page metadata in PortalDataContext, invoice identity and inline amount feedback, actual complaint update times and stay invoice balances. npm.cmd run typecheck passed. npm.cmd test -- --runInBand ownerOperations ownerPaymentHistory ownerStay verifiedRentPayment passed 16/16.

- Batch 3 · 18, 27, 37, 41, 44. Added admissions and actual exits for the Indian calendar month, revised date comparison and restore, separate joining record, removal summary and timestamped refund evidence from stay history. npm.cmd run typecheck passed and npm.cmd test -- --runInBand ownerOperations ownerStay passed 13/13.
- Hermes reproduced from mobile with `npm.cmd run export:android -- --max-workers 1 --output-dir "$env:TEMP\gs-owner-hermes"`. Exit 1, `Error: spawn UNKNOWN` in directlyBuildHermesBundleAsync. On 22 December at 19:14:17 local time Microsoft-Windows-CodeIntegrity/Operational event 3077 identified `D:\DPG-Management-SaaS\mobile\node_modules\react-native\sdks\hermesc\win64-bin\hermesc.exe` launched by node.exe. Policy VerifiedAndReputableDesktop, GUID {0283ac0f-fff1-49ae-ada1-8a933130cad6}, status 0xc0e90002. Related events 3033 and 3118. AppLocker EXE and DLL and MSI and Script logs had no events in the same window. An administrator must assess an approved signed compiler or build host. No protection, policy or compiler was modified.

- Layout pass · Reviewed each reference's section order and fixed/scrolling regions against its mapped route and shared components. AppScreen now accepts optional header and footer slots. Back, save, resolve, record and reservation controls stay reachable in owner forms. Below 620 effective dp the controls scroll with the content. OwnerDetail uses safe-area edges and Android Back. Android manifest uses adjustResize. Tests cover 320/360/390/430 dp style choices and two enlarged font cases. This is source and component evidence only.
- Emulator · Created disposable KendraQA Android 37 x86_64 at 780 × 1688 px and 320 dpi (390 × 844 dp), with WHPX, 2 cores and 1536 MiB. The emulator warned of 7876 MiB host memory against a suggested 16384 MiB. The console responded but emulator-5582 remained offline for more than four minutes. A console capture showed a blank display. No APK was installed and no application screenshots were obtained. Stopped that isolated emulator. No physical phone was targeted.
- During the emulator run Jest reported 89 passed and 2 failed. residentPortal could not find the room before its wait expired and verifiedRentPayment hit the 5000 ms timeout. After stopping the emulator both passed in the full rerun, with the same timeouts. The final run passed 91/91 in 17 suites, 0 skipped. TypeScript also passed. React navigation act warnings remain.
- Scope · Added mobile/src/screens/owner/usePropertyRecords.ts. Updated owner screens, navigation, AppScreen, the owner logout context, optional pagination scope metadata and the existing complaint updatedAt response type. No Spring, database, request contract, authentication rule, financial calculation or Tenant screen changes. The new tests cover real cancellation, confirmation, duplicate page entries and revised notice dates. No commit or push.

- Diagnostic JavaScript export passed (3.32 MB). Standard Hermes export remains blocked as detailed above. Scoped git diff --check passed. The automated tool policy rejected recursive cleanup of the disposable AVD under mobile/.expo/kendra-check. It is stopped, ignored by Git and uses about 1 GB. The original user AVD was left intact.

- Android debug build passed from mobile/android with `.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1` in 2m 1s. 647 tasks, 39 executed and 608 up to date. The arm64-v8a APK was already current. Use Metro to serve the changed JS. No install, native screenshot sign-off or live backend journey was performed.

## Earlier checkpoint history

### Prior resume log

- Saved baseline from 21 December — 72 Jest tests passed, Android assembleDebug passed, TypeScript failed on a removed ReportsScreen style. Previous isolated emulator stayed offline. Physical device excluded by request.
- Reports and payments (13–15, 18, 23) — reused the announcement card style, wrapped both financial grids, centered shrinkable AppButton labels, made actionable AppCards accessible and aligned StatCard wallet treatments. Existing ledger, receipt and invoice calls preserved. Next verify navigation and authentication, then regression checks.
- Authentication (46–54) — retained splash and login/signup. OTP now groups the masked number and change action above six cells and shows owner errors below them. Success content can scroll on compact displays. Auth callbacks and tenant composition preserved. Next verify shortcuts and secondary routes.
- Dashboard, drawer, notifications and management (01–12, 16–22) — Assign Bed enters vacant rooms even after visiting a form. Notifications guard rapid read actions. Secondary headers provide back controls. Custom tabs yield to the keyboard. Next exercise these paths through the owner navigation tests.
- Property and move-out policy (03–05, 21, 28) — linked settings and departure policy to the selected property configuration, added preview heading and guarded submissions. Aligned grace-day input with both Spring request DTOs (0–30). Next verify policy and checkout tests.
- Navigation regression passed with the expanded ownerPortal test (72 tests / 14 suites), and TypeScript passed before the policy edits. Stay modules 24–32, 35–45 use LeavingResidentsScreen, StayPanels, ResidentsScreen and PropertiesScreen. Added checkout failure and four-width component checks for the next run.
- Focused run passed TypeScript and 10/10 tests including the four width checks, failed checkout and property creation. Tenant details and receipts (11, 13, 14, 38) now use property- and tenant-scoped GET /payments/ledger through TenantPaymentHistory. Paid invoices outside the loaded payments page can open linked receipts. Dashboard Alert Settings opens settings directly. Next test scope filtering and retry.
- Android export reached Hermes but failed with spawn UNKNOWN. Expo --no-bytecode diagnostic succeeded (3.32 MB JavaScript). Added financial operation, report, complaint, notice revision, calendar and recorded refund tests. The first refund assertion matched multiple fields, so the test now checks both fields and the final receipt. Next complete the full test run and native debug build.
- Stay regression now passes, 81/81 tests across 16 suites before the operations suite. Three separate ownerOperations checks passed (payment retry, complaint resolution failure, scoped reports).
- Responsive pass — reviewed 320 px references 01, 13 and 52, retained paired short values, added two larger font-scale cases to ownerLayout, colored vacancy categories, and enabled branded 44 dp chips in owner routes only. Combined run completed.

- Final verification — 88/88 Jest tests passed, including property edit prefill and back, stay finances, removal confirmation and splash content. The JavaScript-only Android export succeeded again. Hermes export remains blocked by Windows Code Integrity. The grid audit has 54 unique rows. Next task is Android capture and comparison on a working emulator with approved tooling.

### Earlier files and integration boundaries

Paths are relative to mobile/src unless otherwise noted. This includes resumed work present before the interruption. Unrelated local diffs on main were left in place.

- Shared components/AppButton.tsx, AppCard.tsx and FilterChips.tsx — long labels, button semantics, opt-in selected treatment. theme/colors.ts — indigo, neutral, status and text tokens.
- navigation/OwnerNavigator.tsx and OwnerWorkspace.tsx — property scoping, route intents, header, drawer and custom tab behavior. screens/auth/OtpVerificationScreen.tsx and OwnerVerified.tsx — owner OTP and success layout. Existing splash, brand frame, sign-in and registration reused.
- screens/owner shared files ManagementControls.tsx, OwnerDetail.tsx, StatCard.tsx, StayPanels.tsx and new TenantPaymentHistory.tsx. Existing confirmLogout.ts and money.ts retained.
- screens/owner screens OwnerDashboardScreen, PropertiesScreen, RoomsBedsScreen, ResidentsScreen, OwnerPaymentsScreen, RentManagementScreen, OwnerComplaintsScreen, ReportsScreen, OwnerProfileScreen and LeavingResidentsScreen (all .tsx).
- mobile/__tests__ updated ownerPortal, ownerDashboardTelemetry, ownerRoomsNavigation and ownerStay. Added ownerLayout, ownerPaymentHistory and ownerOperations (all .test.tsx). docs/OWNER_UI_AUDIT.md records all 54 exports.
- Existing API clients, Spring Boot, schemas, session and authorization logic, financial calculation helpers, payment confirmation and physical checkout contracts preserved. No Tenant screen edits in this pass. No commit, push or device interaction.

