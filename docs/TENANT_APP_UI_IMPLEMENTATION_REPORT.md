# Tenant UI implementation report

## Scope

The audit counts 47 surfaces including inline states and shared entry points. 39 receive a direct change or inherit a Tenant-only UI fix. The eight startup, authentication and security-entry surfaces retain their existing layouts. The [audit](TENANT_APP_UI_AUDIT.md) identifies source references and states, the [priority register](TENANT_APP_UI_FIX_PRIORITY.md) describes defects and the [visual report](TENANT_APP_VISUAL_QA_REPORT.md) lists images, coverage and limits. The stable evidence key joins the reports.

## Per-surface implementation

| Key | Surface | Route | Issue groups | Implementation |
|---|---|---|---|---|
| splash | Startup | Root reveal | K | Inspected. Existing shared entry flow retained. |
| portal | Portal choice | Auth / Portal | - | Inspected. Existing shared entry flow retained. |
| help | Portal help | Portal inline | - | Inspected. Existing shared entry flow retained. |
| login | Phone login | Auth / MobileLogin | - | Inspected. Existing shared entry flow retained. |
| invitation | Invitation | MobileLogin inline or invitation link | - | Inspected. Existing shared entry flow retained. |
| otp | Verification | Auth / OtpVerification | - | Inspected. Existing shared entry flow retained. |
| lock | App lock | Root / AppLock | - | Inspected. Existing shared entry flow retained. |
| setup | Security setup | Root / SecuritySetupModal | - | Inspected. Existing shared entry flow retained. |
| drawer | Menu | Resident / ResidentStack drawer | D | Read the selected child tab. Scroll branding and account with the menu. Use insets and an opaque identity card. |
| drawerLogout | Logout dialog | Drawer / Logout | D | Allow Android Back to cancel the dialog. |
| home | Dashboard | ResidentHome | T R | Reflow room metadata, deposit and quick actions. Keep rent and dates readable. |
| room | My Room | MyRoom | T R | Stack room and bed at compact widths. Separate words in revision status. |
| amenities | Property and amenities | MyRoom sheet | S R | Increase the View All target and allow contact values to wrap. Shared sheet controls. |
| agreement | Financial terms | Stay / Agreement | H R | Use light stack header, readable pairs and a named progress indicator. |
| payments | Payments | MyPayments | T R | Stack compact balances and invoice badges. Replace enum separators in status. |
| rent | Rent breakdown | MyPayments sheet | S R | Wrap long amounts and dates. Increase sheet Back and Close targets. |
| method | Payment method | Home or MyPayments sheet | S R | Name the loading indicator. Increase method and navigation targets. |
| verification | Payment verification | Payment method result | S R | Reuse improved sheet, status badge and detail pairs. |
| paymentDetail | Payment details | MyPayments submission sheet | S R | Separate words in method names. Reuse improved sheet and pairs. |
| history | Payment history | PaymentHistory | H R | Wrap receipt, document and invoice actions. Increase link targets. |
| receipt | Receipt preview | PaymentHistory sheet | S R | Wrap status, identifiers and values. Improve sheet navigation. |
| deposit | Security deposit | Stay / Deposit | H R | Separate status words. Wrap deposit values. Light stack header. |
| notice | Move-out request | Stay / Notice | H R | Announce invalid date or reason. Light stack header. |
| summary | Notice review | Stay / Notice inline | H R | Allow long values to wrap and enlarge Edit. |
| instructions | Checkout instructions | Stay / Notice sheet | S | Increase Back and Close targets. |
| settlement | Settlement | Stay / Settlement or closed Notice | H R | Light stack header, wrapping pairs and readable status. |
| refund | Refund receipt | Stay sheet | S R | Wrap receipt fields and enlarge navigation targets. |
| past | Past stay | Stay / History | H R | Light header and wrapping amounts and dates. |
| complaints | Complaints | ResidentComplaints | T B | Two columns for counts. Larger links and status badges that resist shrinking. |
| form | Raise complaint | ResidentComplaints sheet | S | Announce validation. Increase category and priority targets. |
| complaintHistory | Complaint history | ResidentComplaints inline | T B | Handle hardware Back while focused. Restore overview and all filter. |
| detail | Complaint details | ResidentComplaints sheet | S R | Keep status intact and enlarge sheet controls. |
| timeline | Status timeline | Complaint details toggle | S R | Wrap event dates and enlarge sheet controls. |
| notifications | Notifications | Notifications | H | Light header and larger filter and mark-read targets. |
| notificationDetail | Notification details | Notifications sheet | S | Larger Back and Close targets. |
| profile | Profile | ResidentProfile | T R | Wrap status chips. Increase navigation row targets. |
| kyc | KYC details | Profile or Agreement sheet | S R | Wrap identity pairs. Give errors alert semantics. |
| kycEdit | ID details | KYC inline | S | Increase document choice targets and preserve selection semantics. |
| settings | Account settings | Settings | H R | Opt into Tenant security layout, stack status and shrink text around switches. |
| edit | Personal information | Settings or Agreement sheet | S R | Wrap phone and email rows and announce validation errors. |
| preferences | Notification preferences | Settings sheet | S | Extend switch hit areas and enlarge sheet controls. |
| pin | Set PIN | Settings / SecuritySettingsSection modal | H | Scrollable form with labelled dismissal and hardware Back. |
| changePin | Change PIN | Settings security modal | H | Same Tenant-only PIN form handling. Not exercised with a stored PIN. |
| forgotPin | Forgot PIN | Settings security modal | H | Same Tenant-only PIN form handling. No recovery request made. |
| logout | Account logout | ResidentProfile sheet | S R | Wrap account details and enlarge sheet Back and Close. |
| announcements | Announcements | Announcements | H A | Light stack header. Allow title and priority to wrap. |
| food | Weekly food menu | FoodMenu | H A | Light stack header. Stack meal labels with content and wrap day heading. |

## Shared code and checks

- TenantUI is imported only by the resident screens and ResidentNavigator and ResidentTabNavigator. The drawer and its selection logic are Tenant-only. The six nested stack routes now override the inherited dark header locally. No changes to the app navigation theme or Owner navigator.
- SecuritySettingsSection has two production consumers, OwnerProfileScreen and resident Settings. Only the latter opts into the new layout. The original Owner container remains a View and uses its existing row and dialog behavior. Shared AppInput, AppButton, AppCard, AppScreen, StatusBadge, AuthContext and SecurityContext were left intact.
- New tests exercise all eight compact-layout decisions, button heights and state, pair wrapping, status sizing, and opening and closing the Tenant PIN dialog without saving. Existing tests also exercise conditional flows that were not safe to reproduce on the device.
- No API, backend, authentication, schema, billing, payment processing, dependency or Owner screen files were changed. Testing used the existing H2 test profile with mock SMS and WhatsApp, synthetic accounts and local records. A partial cash fixture in the disposable database supplied a real test receipt without moving funds. No real notification was sent and no funds moved.
- The initial Jest runs included one new test checking the wrong element and intermittent lookup failures in existing tests. After fixing the assertion, the focused run passed 27 tests. The standalone full run passed 104 tests in 18 suites. TypeScript passed with npm.cmd run typecheck. Logs are in local-diagnostics/tenantQA under type3.log, focused.log and jest3.log.
- Branch main, commit aba3e6efb89f8f69a1672bd7573e8b5105e7af70. A porcelain snapshot of the 209 pre-existing entries was taken before work. The check compares paths and status flags. It is not a byte-for-byte archive of pre-existing edits.

## Verification and limits

- **TypeScript PASS** with npm.cmd run typecheck and **Jest PASS** with npm.cmd test -- --runInBand, run from mobile. Both returned zero. The earlier intermittent failures are retained in jest.log and jest2.log.
- **Android debug build PASS** with gradlew.bat :app:assembleDebug --offline --max-workers=2 from mobile/android. See build2.log. Device QA used the existing debuggable installation and live Metro bundle. The newly assembled APK was not installed separately.
- **Owner regression PASS for the checked path** at the original 432 dp and font 1.0. Signed into the isolated owner account, opened Account, entered Account Settings, scrolled to Authentication & Security, opened Set Application PIN and dismissed it without saving. Returned to Account and signed out. Evidence is under owner/ in the local QA folder. No other Owner screen imports the changed shared component. No PIN, biometric or billing settings changed.
- **Git preservation**. All 209 original porcelain entries remain with unchanged status flags. The 217 final entries include the four reports, new test, SecuritySettingsSection and the two previously clean resident list screens. Other edits are within files already in the baseline. No index or branch operations were performed.
- **Device cleanup**. Verified physical density 400 with no override and font scale 1.0. Signed out both portals, stopped the debug client and temporary test servers, and removed only the two ADB reverse mappings created for QA.
- **Readiness**. Suitable for review, with incomplete release evidence. 22 of 23 issues have code fixes. Shared startup branding is open. Nine conditional surfaces and additional states lack full phone evidence. Before evidence was representative, not a full matrix. The 37 PASS entries cover the observed states only.
