# Performance results

## Measurement scope

The comparison starts from the local source at `perf/source-baseline`, including edits already in the working tree. Review just the performance work with `git diff perf/source-baseline..perf/optimized`. The working branch and its staging area were left in place. No schema, deployment, service plan or infrastructure changes were made.

## Authenticated backend reads

Spring Boot MockMvc ran against the isolated Flyway H2 test profile with synthetic users and mocked authentication. Each request clears the persistence context and resets Hibernate statistics. SQL counts include authentication. The test creates residents but no corresponding payment, invoice or booking history. Those empty searches are controls for request overhead. Their times cannot predict performance with large histories.

| Endpoint | Residents | SQL before → after | Entities before → after | Median ms before → after | p95 ms before → after |
|---|---:|---:|---:|---:|---:|
| `/residents/search?size=10` | 10 | 12 → 3 | 21 → 21 | 13.12 → 20.10 | 16.56 → 29.68 |
| `/residents` | 10 | 12 → 2 | 21 → 21 | 10.98 → 9.37 | 23.61 → 13.68 |
| `/owners/dashboard` | 10 | 14 → 14 | 11 → 1 | 48.80 → 33.05 | 63.13 → 52.02 |
| `/invoices/search` | 10 | 2 → 2 | 1 → 1 | 11.25 → 7.25 | 19.33 → 10.01 |
| `/bookings/search` | 10 | 2 → 2 | 1 → 1 | 17.17 → 5.79 | 27.05 → 7.17 |
| `/residents/search?size=10` | 100 | 102 → 3 | 201 → 21 | 22.00 → 11.83 | 33.53 → 21.10 |
| `/residents` | 100 | 102 → 2 | 201 → 201 | 19.33 → 19.09 | 25.45 → 25.50 |
| `/owners/dashboard` | 100 | 14 → 14 | 101 → 1 | 24.99 → 23.26 | 34.19 → 44.86 |
| `/invoices/search` | 100 | 2 → 2 | 1 → 1 | 5.81 → 5.05 | 13.74 → 11.35 |
| `/bookings/search` | 100 | 2 → 2 | 1 → 1 | 5.35 → 5.33 | 6.75 → 7.80 |

The strongest result is the 100-resident paged search. It loaded 21 entities instead of 201 and its median fell by 46%. The 10-resident search median increased by 6.98 ms. The 100-resident dashboard loaded only one entity but its p95 increased from 34.19 to 44.86 ms. The unpaginated list still builds every response object, so its median barely changed at 100 residents. Treat these timings as indicative. The small sample, JVM warm-up and H2 query planner limit conclusions about PostgreSQL. Investigate small searches and dashboard tail latency in staging before rollout.

The permanent regression test checks the returned page size, total and a maximum of four statements on both resident endpoints at 10 and 100 residents. The full backend suite also exercises property assignment, unassigned residents, booking filters, empty pages, overdue invoices, access isolation and dashboard totals.

For a quick repeat, run `mvn -B -Dtest=ReadPerformanceTest test` in `backend`. For the extended comparison, temporary copies of the pre-change and final test used five warm-ups and 21 measured requests per case, reporting the median, nearest-rank p95 and last measured Hibernate entity load count. Both ran serially. No benchmark data went into the development database.

### What changed

- Resident searches join user accounts, apply booking and invitation rules and page the results in SQL. The unpaginated route keeps its full response.
- Booking and invoice searches page before mapping. Invoice items load for the requested page. Equal sort keys use a stable ID tie-breaker. Database collation can affect names with accents or mixed scripts.
- Owner dashboards scope histories by property and compute occupancy, resident, KYC and complaint counts in SQL. Financial calculations remain in the existing service. The dashboard still reads potentially large histories for the selected property.
- The Firebase Admin client now has explicit connection, read and write timeouts. The login page aborts after 15 seconds.

## Web delivery

| Metric | Before | After |
|---|---:|---:|
| Initial JavaScript | 217.43 KB | 193.04 KB |
| Initial JavaScript, Gzip | 64.54 KB | 60.00 KB |
| HTML, CSS and initial JavaScript, Gzip | 69.06 KB | 64.52 KB |
| Local load event | 77.4 ms | 66.0 ms |
| Local first contentful paint | 112 ms | 104 ms |
| Simulated slow load event | 677.5 ms | 663.5 ms |
| Simulated slow first contentful paint | 704 ms | 680 ms |

These timings are medians from five alternating runs of each production build in headless Edge. The test server disabled caching and compressed responses. The slow condition added 150 ms plus the transfer time at 200,000 bytes per second to each response. This simulates network delays only. The browser rendered the expected heading for all five routes. The initial audit ran separately and had slightly different medians. Treat small timing differences as directional.

## Android and mobile

| Fresh Expo Android export | Before | Data loading batch | Final |
|---|---:|---:|---:|
| Hermes bytecode, bytes | 5,463,981 | 5,467,813 | 5,471,963 |
| Assets, bytes | 6,211,540 | 6,211,540 | 5,866,640 |
| All export files, bytes | 11,679,126 | 11,682,958 | 11,342,144 |
| Jest tests passed | 123 | 125 | 127 |

The export includes 7,982 more bytecode bytes and 344,900 fewer font bytes. Total export size fell 336,982 bytes. APK and installed sizes were not measured. The older JavaScript file in the initial audit was a different output format.

For a single property catalogue page, the original owner startup scheduled 19 reads including the independent owner profile request omitted in the initial estimate. It now schedules 18. Tenant startup goes from 11 to 10. These are source-level counts excluding token registration, retries and extra catalogue pages. The dashboard was already rendered before background work finished. The owner still requests the profile, catalogue and dashboard up front. Secondary tasks run with four slots, and multi-page property snapshots use at most three parallel page reads. The tenant menu loads on opening and refresh. Identical concurrent reads can share work across screens within the same session.

The owner drawer skips unrelated data updates. Owner notifications, tenant notices and standalone invoice payment histories use virtualized lists. Inline payment histories retain the parent scroll surface. Notification reads display optimistically, with rollback tested against an overlapping successful update. Payment, booking and identity actions still wait for confirmation.

## Verification and remaining work

- Backend package build and all 91 tests passed, including the performance fixture. Mobile type checking, 23 Jest suites and the production Android export passed. Jest still logs existing asynchronous React test warnings. The web production build and direct-route checks passed. There is no web test script.
- Validate PostgreSQL execution plans, collation, query timings and tenant isolation on representative staging data. Check the 250 ms p95 target on that environment before proposing indexes.
- Verify scrolling, large fonts, screen readers, pull-to-refresh, property switching, notification rollback and startup on a low-end physical Android device. No physical-device frame rate or memory measurements were taken.
- Production deployment, caching headers, CDN, region placement, scaling, Redis read caching, background dispatch, tracing and real-user monitoring remain outside the approved batches. Reassess them with production data and an approved telemetry destination.
- The dependency audit found no safe package removal with demonstrated runtime benefit. Retain native peer dependencies. No packages were added.
