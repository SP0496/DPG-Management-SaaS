# GrihaSutra performance review

Local comparison of `perf/integration` through `abb4a5d` with fetched main `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`. No publication. Android verification remains blocked. The results concern synthetic fixtures only.

## Integration record

22 commits in `perf/source-baseline..perf/optimized`. The approved 2 Take, 16 Adapt, 4 Skip became **1 Take, 14 Adapt, 7 Skip** under the final UI constraint. No merges or mechanical conflicts. The manual resolutions below kept main's current workflows. Application and test changes span 27 files with 704 additions and 248 deletions before this report.

| Commit | Source | Decision and resolution |
|---|---|---|
| f008cf7 | Separate approval | Test only. Fix the India date for one billing case. Retain every original assertion. |
| 7bf8c00, fe79dfd | 6a91c3b, 25100df | Adapt. Add query-count regression coverage, join resident accounts and page search. Use sets of active and notice-period bookings and pending invitations. Preserve global unassigned semantics. |
| eb8915d | 1929118, cfcfc3f, 8f0d751 | Adapt. Page ordinary invoice and booking searches in SQL. Use ID tie-breaks, bounded sizes and page-only invoice items. Add scoped tests. Overdue searches still filter history in Java to preserve billing rules. |
| c90c718 | 2340675, e83b85d | Adapt. Scope owner histories by property before hydration. Aggregate beds, residents, KYC and complaints. Relate payments to owner invoices while retaining gateway orders, documents and financial calculations. |
| 12016ab | 4557e13 | Adapt. Firebase Admin connect timeout 5 s and read/write 10 s per operation. SDK retries can extend total time. |
| 8c6a058 | 8a2348c | Adapt. Share in-flight catalogue GETs only, separated by URL, token and timeout. Invalidate at hook replacement, write and refresh boundaries. |
| 79c19ed | 8634cd4 | Adapt. Three catalogue workers and five secondary workers. Retain all calls including gateway orders for both roles, owner gateway status and food menu. |
| c1d9890 | ca0b689, 931fd73 | Adapt. FlatList in notifications and resident announcements. Memoize the owner workspace using main's drawer inputs. |
| 70431ad | 77f95eb | Take. Home stays eager, four secondary routes load on demand inside the existing shell. |
| abb4a5d | d06ee33 | Adapt. Abort stalled web login at 15 seconds, clear the timer and allow retry. |
| This report | a73f7e2 | Adapt. Measure this release base separately. |
| Excluded | 1a46e6e, 7cfd228, 97a3965, ffe09af | Skip. Absent property hook and associated test, absent font, incompatible payment-history screens. |
| Excluded | 172a16a, 974541a, 11b9d98 | Skip. Skeletons and optimistic notification reads change visible behavior. The new rollback test assumes optimistic reads. Existing tests stay intact. |

## Verification

Counts are passed / failed / skipped. A dash indicates no cases. Backend used JDK 17, H2 and Redis auto-configuration excluded with a loopback Redis override. Provider tests used fixtures. No schema, migration, index, dependency, SDK or deployment edits.

| Area and command | Baseline exit and counts | Integrated exit and counts |
|---|---|---|
| backend `mvn -o -B compile` | 0, — | 0, — |
| backend `mvn -o -B package` including Surefire | 1, 82/1/0 billing date | 0, 85/0/0 both before and after assignment refinement |
| Flyway within package | 8 validated and applied | 8 validated and applied, embedded exit 0 |
| Archived backend `mvn -o -B test-compile` then `mvn -o -B -Dtest=IntegrationBaselineTest test` | 0 then 0, 1/0/0 | 0 then 0, 1/0/0. Repeat test exit 0, 1/0/0 |
| mobile `npm run typecheck` | 0, — | 0, — |
| mobile `npm test -- --runInBand --json --outputFile=<scratch>/final.json` | 1, 60/1/0 then 1, 58/3/0 under load then 0, 61/0/0 idle | 0, 66/0/0 in 14 suites |
| mobile `jest --runInBand --modulePaths <mobile/node_modules> --roots <probes> --runTestsByPath <probes>/startup.test.js` | 0, 2/0/0 after fixing probe module resolution | 0, 2/0/0 |
| mobile `npm run export:android -- --output-dir <scratch>/android --max-workers 2` | 1, — | 1, —. Hermes bytecode generation failed with spawn UNKNOWN. Application Control blocked the SDK 52 executable at baseline. |
| mobile same export with `--no-bytecode` to androidJS | 0, — | 0, —. Diagnostic only. |
| mobile/android `gradlew.bat :app:assembleDebug --no-daemon --max-workers=2 --console=plain` | 1, — missing google-services.json | 1, — same missing file at :app:processDebugGoogleServices. Signing not reached. |
| web `node_modules/.bin/tsc.cmd --noEmit` and `npm run build` | 0 each, — | 0 each, — after both web changes |
| root `node <scratch>/webprobe.cjs smoke` | 1 then 0 after waiting for paint, 7/0/0 | 0, 7/0/0 each time, five direct routes and two local login outcomes |
| root `node <scratch>/stall.cjs smoke` | Not run. New timeout. | 0, 7/0/0 including a held request and successful retry |
| root `node <scratch>/webprobe.cjs timing` | 0, 10/0/0 | 0, 10/0/0 |

The isolated baseline billing retry exited 1 with 1/1/0. Baseline Jest failures involved telemetry, owner portal and rooms navigation. Isolated telemetry passed 3/0/0. No test timeouts were extended.

### Targeted checks

Backend used `mvn -o -B -Dtest=<classes> test`. Targeted runs used tiered compilation capped at level 1 and three active CPUs. Mobile used `npm test -- --runInBand --runTestsByPath` with files under `__tests__`.

| Target | Classes or test files | Exit | Counts |
|---|---|---:|---|
| billing | AutomatedRentBillingIntegrationTest | 0 | 2/0/0 |
| res | ResidentReadTest, OwnerPortalIntegrationTest, ResidentPortalIntegrationTest, EndToEndTenantFlowIntegrationTest | 0 | 7/0/0 |
| pages | ScopedReadTest, OwnerPortalIntegrationTest, ResidentPortalIntegrationTest, AutomatedRentBillingIntegrationTest, VerifiedRentPaymentIntegrationTest, EasebuzzGatewayPaymentIntegrationTest | 0 | 10/0/0 |
| dashboard | ScopedReadTest, OwnerPortalIntegrationTest, AutomatedNotificationAndDashboardIntegrationTest, EasebuzzGatewayPaymentIntegrationTest, VerifiedRentPaymentIntegrationTest, PaymentDocumentIntegrationTest | 0 | 11/0/0 |
| firebase | FirebaseConfigTest, FirebaseAdminTokenVerifierTest, OtpAuthenticationIntegrationTest, DevOtpControllerIntegrationTest, DevOtpProductionIsolationTest | 0 | 28/0/0 |
| setread | ResidentReadTest, OwnerPortalIntegrationTest, ResidentPortalIntegrationTest, EndToEndTenantFlowIntegrationTest | 0 | 7/0/0 |
| reads | concurrentReads.test.ts startupPerformance.test.tsx authFlow.test.tsx | 0 | 11/0/0 |
| workers | boundedMap.test.ts startupPerformance.test.tsx ownerPortal.test.tsx residentPortal.test.tsx easebuzzGatewayPayment.test.tsx | 0 | 22/0/0 |
| ui | residentPortal.test.tsx ownerRoomsNavigation.test.tsx ownerPortal.test.tsx ownerDashboardTelemetry.test.tsx | 0 | 16/0/0 |

An early mobile launch preceded creation of concurrentReads and exited 1 with 8 passing cases and one suite load error. The completed suite is recorded above. The first UI typecheck exited 2 due to the COLORS import. Jest passed 16/0/0. After correcting the import both commands exited 0.

## Mobile and web measurements

| Measurement | Before | After |
|---|---:|---:|
| Owner calls / peak in flight | 21 / 7 | 21 / 5 |
| Tenant calls / peak in flight | 11 / 6 | 11 / 5 |
| Owner dashboard / completion, simulated ms | 200 / 600 | 200 / 600 |
| Tenant dashboard / completion, simulated ms | 100 / 300 | 100 / 300 |
| Diagnostic export, bytes across 43 files | 9,714,311 | 9,716,592 |
| Diagnostic JavaScript bytes | 5,130,304 | 5,132,585 |
| Initial web JS, kB raw / gzip | 217.43 / 64.54 | 192.97 / 59.96 |
| Initial HTML + CSS + JS, gzip kB | 69.07 | 64.49 |
| Local median load / FCP, ms | 110.5 / 156 | 52.3 / 88 |
| Simulated slow median load / FCP, ms | 704 / 728 | 664.1 / 688 |

The Jest provider probe used one property page, empty secondary lists, mocked push, no auth bootstrap and 100 ms simulated successful calls. It measured lower concurrency without eliminating any startup calls. A worker test delayed the first page and verified that the free slot continued in order. The diagnostic export grew 2,281 bytes. Device responsiveness remains unmeasured.

Vite production output and loopback headless Edge used gzip and no-store, five home loads per condition. Slow mode delays each response by 150 ms plus compressed size at 200,000 bytes/s. No CPU throttle. Direct entry worked for home, login, privacy policy, terms and domain setup using the local fallback server. Secondary page chunks require additional fetches. Web login used synthetic 401 and 200 responses and a separate held request.

## Backend measurements

Same machine, same external IntegrationBaselineTest source added to isolated backend archives. H2 with one property and one room, occupied bed, active booking, account, profile, January 2026 invoice and base-rent item per resident. No live users or payments. Authenticated MockMvc with serialization, no network. Five warmups then 21 samples per route and size in rotation. Persistence context and statistics reset between requests. SQL and loaded entities come from the last sample. p95 is sample 20 in sorted order, sensitive to individual outliers. Values run from baseline to integrated. Higher latency is a regression in that sample.

| Residents | Read | SQL | Entities | p50 ms | p95 ms |
|---:|---|---:|---:|---:|---:|
| 10 | Resident search, size 10 | 12 → 3 | 21 → 21 | 14.95 → 14.74 | 24.58 → 24.73 |
| 10 | Resident listing | 12 → 2 | 21 → 21 | 11.94 → 11.11 | 26.12 → 26.12 |
| 10 | Owner dashboard | 16 → 16 | 63 → 43 | 41.89 → 47.88 | 78.03 → 93.63 |
| 10 | Invoice search, size 10 | 3 → 4 | 21 → 21 | 16.50 → 19.45 | 25.72 → 38.24 |
| 10 | Booking search, size 10 | 2 → 3 | 11 → 11 | 10.67 → 12.91 | 15.54 → 30.01 |
| 10 | Scoped resident search, size 10 | 14 → 3 | 31 → 21 | 19.89 → 16.53 | 24.05 → 38.71 |
| 10 | Scoped owner dashboard | 16 → 16 | 63 → 43 | 40.08 → 49.53 | 69.76 → 119.29 |
| 100 | Resident search, size 10 | 102 → 3 | 201 → 21 | 22.31 → 6.91 | 41.02 → 9.93 |
| 100 | Resident listing | 102 → 2 | 201 → 201 | 25.16 → 8.34 | 33.68 → 12.30 |
| 100 | Owner dashboard | 16 → 16 | 603 → 403 | 44.50 → 21.97 | 60.43 → 34.72 |
| 100 | Invoice search, size 10 | 3 → 4 | 201 → 21 | 15.57 → 6.94 | 28.44 → 9.60 |
| 100 | Booking search, size 10 | 2 → 3 | 101 → 11 | 10.07 → 5.25 | 24.66 → 9.37 |
| 100 | Scoped resident search, size 10 | 104 → 3 | 301 → 21 | 25.41 → 8.12 | 67.28 → 12.65 |
| 100 | Scoped owner dashboard | 16 → 16 | 603 → 403 | 43.35 → 23.81 | 67.25 → 29.92 |
| 500 | Resident search, size 10 | 502 → 3 | 1001 → 21 | 37.03 → 7.23 | 67.43 → 19.61 |
| 500 | Resident listing | 502 → 2 | 1001 → 1001 | 53.71 → 20.90 | 71.83 → 34.86 |
| 500 | Owner dashboard | 16 → 16 | 3003 → 2003 | 88.42 → 43.84 | 143.42 → 78.68 |
| 500 | Invoice search, size 10 | 3 → 4 | 1001 → 21 | 29.68 → 9.64 | 50.53 → 14.42 |
| 500 | Booking search, size 10 | 2 → 3 | 501 → 11 | 14.42 → 7.18 | 29.20 → 11.52 |
| 500 | Scoped resident search, size 10 | 504 → 3 | 1501 → 21 | 42.21 → 12.59 | 75.52 → 28.15 |
| 500 | Scoped owner dashboard | 16 → 16 | 3003 → 2003 | 92.12 → 45.70 | 173.41 → 73.22 |

### Regression investigation

- At 500 residents the first port cut scoped search to 3 statements but raised median / p95 from 42.21 / 75.52 to 104.99 / 143.95 ms. It used two correlated assignment checks per profile. Commit fe79dfd replaced these with independent booking and invitation ID sets. The resulting 12.59 / 28.15 ms is the first final run. Statement count alone missed the regression.
- Ten-resident unscoped search moved from 14.95 / 24.58 to 14.74 / 24.73 ms. SQL fell from 12 to 3 but the same 21 entities were loaded. Scoped p95 rose from 24.05 to 38.71 ms. Several other small-fixture routes regressed, especially dashboard and booking tails. Invoice and booking pages add one count statement with no reduction in hydrated entities at 10. The first fixture also runs earliest in JVM warmup. These are plausible costs, not isolated causes.
- The 100-resident dashboard p95 moved from 60.43 to 78.96 ms in the first port, then 34.72 ms in the final benchmark. Dashboard code did not change between the two integrated samples. It still issues 16 statements and loads 403 instead of 603 entities. No consistent tail-latency guarantee follows from these samples.

### Repeat on the same final build

The 10-resident search p95 improved to 13.74 ms on repeat. The 100-resident owner dashboard p95 rose to 67.97 ms, 12.5% above baseline. Scoped dashboard and booking search p95 at 100 also exceeded baseline. Treat the small and medium tail results as unresolved. All seven 500-resident routes beat baseline at both percentiles in both final runs.

Second JVM launch, same data and sampling. All times in ms. The comparison above retains the first final run.

| Read | 10 p50 / p95 | 100 p50 / p95 | 500 p50 / p95 |
|---|---:|---:|---:|
| Resident search, size 10 | 9.36 / 13.74 | 12.53 / 22.96 | 6.61 / 20.26 |
| Resident listing | 7.07 / 10.40 | 10.66 / 21.54 | 17.70 / 31.10 |
| Owner dashboard | 28.47 / 51.76 | 41.83 / 67.97 | 38.85 / 70.96 |
| Invoice search, size 10 | 12.47 / 18.31 | 10.91 / 28.05 | 6.69 / 15.58 |
| Booking search, size 10 | 8.71 / 10.84 | 9.60 / 28.88 | 6.55 / 11.93 |
| Scoped resident search, size 10 | 9.75 / 15.87 | 13.31 / 22.39 | 10.33 / 18.52 |
| Scoped owner dashboard | 31.86 / 45.04 | 43.62 / 74.17 | 41.48 / 76.73 |

## Feature coverage and manual release checks

Both revisions used the same existing suites except for the approved date stabilization on integration. These are partial automated checks. A passing suite cannot establish visual or financial equivalence for every case.

| Area | Automated evidence | Manual check before release in an isolated environment |
|---|---|---|
| Owner and tenant login, OTP, sessions | Firebase verifier, OTP, dev isolation, mobile auth, PIN and 401 refresh tests | Verify real provider timeout and retry, resend, session restore, logout and switching accounts during pending reads. |
| Properties, rooms, beds, onboarding, KYC, invitations, profiles | Owner and resident portal, invitation and tenant flows, scoped counts, rooms navigation | Switch properties with slow requests, verify isolation, inactive properties, large catalogues, KYC documents, duplicate names, pending invitations and unassigned accounts. |
| Bookings and stays, rent, pro-rating, deposits, invoices | Booking, billing, proration and invoice assertions, scoped page boundaries | Compare tied records, check-in/out, notice period, deposit return, grace-day cutoffs, partial payments and invoice lines. Full deposit lifecycle lacks dedicated coverage. |
| UPI, bank, gateway, payment verification, history, documents, refunds and settlements | Verified rent, PDF, Easebuzz adapter, webhook and isolation tests, mobile refund and status screens | Reconcile UTR and bank flows, gateway retries, receipts, refunds, settlements and balances against sandbox records. Live transfers and final settlement lifecycle unverified. |
| Notifications, WhatsApp, complaints, announcements | Automated notification and dashboard, resident and owner portal tests | Check read failures, links, real push, complaint updates, announcement search and load more. No WhatsApp test identified. Verify separately if enabled. |
| Dashboards and reports | Telemetry and scoped/unscoped counts, role flows | Compare every tile, recent documents and financial reports with known totals for two owners and several properties. No dedicated financial report test identified. |

### Not run and residual risk

- Not run on PostgreSQL or production. No authorized representative test database. Validate migrations on an isolated PostgreSQL clone, compare query plans, case and accent handling, UUID nulls and repeated page keys. SQL collation and deterministic ID tie-breaks can order equal values differently from the prior in-memory sort.
- Not run on a low-end phone. No debug APK or production Hermes export. Use an approved build host with the existing SDK allowed and authorized test Firebase configuration. Verify signing inputs, build both artifacts and measure installed startup, long-list frames, memory and render counts. Compare drawer, badges, keyboard, refresh, large text, screen reader, modal close and first/last rows. No visual parity claim.
- Not run against live Firebase, WhatsApp, Easebuzz, banking or production login services. No provider credentials or production data used. No web unit-test script. Verify deployed SPA fallback, deep-link refresh, chunk errors and navigation separately.
- No standalone dashboard aggregate isolation benchmark or exhaustive JSON comparison. Synthetic fixtures lack varied occupancies, refunds and payment histories. Verify multi-property results and tail latency before rollout.
- Secret review covered added lines for common credential formats, private keys, tokens and credential-bearing URLs, plus protected filenames. No matches in application changes. Pattern matching cannot rule out all secrets. External test harnesses and build outputs stay local.

### Changed files

```text
backend/src/main/java/com/pgmanagement/saas/modules/auth/firebase/FirebaseConfig.java
backend/src/main/java/com/pgmanagement/saas/modules/booking/repository/BookingRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/booking/service/BookingService.java
backend/src/main/java/com/pgmanagement/saas/modules/complaint/repository/ComplaintRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/invoice/repository/InvoiceRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/invoice/service/InvoiceService.java
backend/src/main/java/com/pgmanagement/saas/modules/owner/service/OwnerDashboardService.java
backend/src/main/java/com/pgmanagement/saas/modules/payment/repository/PaymentDocumentRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/payment/repository/PaymentOrderRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/payment/repository/PaymentRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/resident/repository/ResidentProfileRepository.java
backend/src/main/java/com/pgmanagement/saas/modules/resident/service/ResidentService.java
backend/src/main/java/com/pgmanagement/saas/modules/room/repository/BedRepository.java
backend/src/main/java/com/pgmanagement/saas/shared/dto/PagedResponse.java
backend/src/test/java/com/pgmanagement/saas/AutomatedRentBillingIntegrationTest.java
backend/src/test/java/com/pgmanagement/saas/ResidentReadTest.java
backend/src/test/java/com/pgmanagement/saas/ScopedReadTest.java
mobile/__tests__/boundedMap.test.ts
mobile/__tests__/concurrentReads.test.ts
mobile/src/api/apiClient.ts
mobile/src/components/NotificationsModal.tsx
mobile/src/context/PortalDataContext.tsx
mobile/src/navigation/OwnerWorkspace.tsx
mobile/src/screens/resident/AnnouncementsScreen.tsx
mobile/src/utils/boundedMap.ts
web/src/App.tsx
web/src/pages/LoginPage.tsx
docs/PERFORMANCE_RESULTS.md
```
