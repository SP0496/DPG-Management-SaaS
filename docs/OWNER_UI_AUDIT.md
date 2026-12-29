# GrihaSutra Kendra screen audit

## Saved inventory

All 54 code.html paths matched one ZIP entry each. 45 Kendra and 7 shared states apply. 33 and 34 belong only to the Tenant Portal. The initial audit marked all 54 partial. The resume checkpoint had 39 implemented and 13 partial among the 52 applicable states.

### Partial at resume

| ID | Screen | Stitch reference |
|---|---|---|
| 02 | Navigation Drawer | `02._navigation_drawer/code.html` |
| 03 | Properties | `03._properties/code.html` |
| 13 | Payments | `13._payments/code.html` |
| 15 | Record Payment | `15._record_payment/code.html` |
| 17 | Complaint Details | `17._complaint_details/code.html` |
| 18 | Reports Analytics | `18._reports_analytics/code.html` |
| 21 | Account Settings | `21._account_settings/code.html` |
| 22 | Logout Confirmation | `22._logout_confirmation/code.html` |
| 27 | Request Date Change | `27._request_date_change/code.html` |
| 37 | Joining Payment States Receipt | `37._joining_payment_states_receipt/code.html` |
| 39 | Monthly Rent Deposit Details | `39._monthly_rent_deposit_details/code.html` |
| 41 | Removal Notification Audit Log | `41._removal_notification_audit_log/code.html` |
| 44 | Refund Recording Settlement Receipt | `44._refund_recording_settlement_receipt/code.html` |

## Current status of all 52 applicable references

N1 means no native app screenshot. The debug client requires Metro and automatic approval review rejected both local development-server launches. There was no existing server on 8081. On KendraQA the standard ARM64 APK crashed loading libreactnative.so. The diagnostic packaging build reached the Expo development activity. Android displayed system ANRs. The emulator reached the isolated Spring health endpoint with HTTP 200. Every implemented row therefore has the same evidence gap. No MATCH, MINOR or MAJOR ratings were assigned. The six contract blocks also have no native captures.

For each row, compare section order, spacing, type, color, touch targets, navigation and Back, scrolling, keyboard clearance and safe areas at small and large sizes. Exercise loading, empty and error branches where applicable. Recheck the same state after any correction. HTML renders and component tests alone cannot establish these results. All 52 unique paths were matched again to the ZIP containing 54 HTML files.


Each row has one current status. Blocked rows have working UI for the existing contract. The corrections column specifies the missing behavior. Related Jest tests cover selected branches, not full screen parity.

| ID | Stitch reference | Screen | Native component | Route | API or source | Current status | Related test | Corrections and limitations | Native comparison |
|---|---|---|---|---|---|---|---|---|---|
| 01 | `01._owner_home_dashboard/code.html` | Owner Home Dashboard | OwnerDashboardScreen | OwnerDashboard | /owners/dashboard | Implemented, not visually verified | ownerDashboardTelemetry | Reordered vacancy, shortcut, activity and automation sections. Forecast suppresses incomplete totals. | NOT VERIFIED (N1) |
| 02 | `02._navigation_drawer/code.html` | Navigation Drawer | OwnerWorkspace | Drawer | /properties | Implemented, not visually verified | ownerRoomsNavigation | Grouped navigation, departure and unread badges. All three Coming Soon entries are disabled as shown in Stitch. | NOT VERIFIED (N1) |
| 03 | `03._properties/code.html` | Properties | PropertiesScreen | Properties | /properties | Implemented, not visually verified | ownerPortal | Active and vacancy filters search the full owner catalog with inventory loading and error handling. | NOT VERIFIED (N1) |
| 04 | `04._property_details/code.html` | Property Details | PropertiesScreen | Properties | /properties | Implemented, not visually verified | ownerPortal | Property address, contact, rooms, amenities and billing with edit and deactivate actions. | NOT VERIFIED (N1) |
| 05 | `05._add_property/code.html` | Add Property | PropertiesScreen | Properties | /properties | Implemented, not visually verified | ownerPortal | Pinned step actions on tall screens, scrolling fallback on compact screens. Reviewed create and edit navigation. | NOT VERIFIED (N1) |
| 06 | `06._rooms_beds/code.html` | Rooms Beds | RoomsBedsScreen | RoomsBeds | /rooms, /rooms/beds | Implemented, not visually verified | ownerRoomsNavigation | Floor and vacancy filtering with room summaries. Filters depend on room pages. | NOT VERIFIED (N1) |
| 07 | `07._room_details/code.html` | Room Details | RoomsBedsScreen | RoomsBeds | /rooms, /rooms/beds | Implemented, not visually verified | ownerRoomsNavigation | Bed state, tenant and scheduled departure cues. Existing maintenance and assignment actions. | NOT VERIFIED (N1) |
| 08 | `08._add_edit_room/code.html` | Add Edit Room | RoomsBedsScreen | RoomsBeds | /rooms, /rooms/beds | Implemented, not visually verified | ownerRoomsNavigation | Pinned Save Room with scrolling fallback. Room capacity still follows bed creation. | NOT VERIFIED (N1) |
| 09 | `09._bed_assignment/code.html` | Bed Assignment | ResidentsScreen | Residents | /bookings | Implemented, not visually verified | ownerRoomsNavigation | Reservation actions below the financial agreement. Verified tenant and vacant bed remain prerequisites. | NOT VERIFIED (N1) |
| 10 | `10._residents/code.html` | Residents | ResidentsScreen | Residents | /residents/search, /residents/{id}/verify-kyc, /residents/{id}/reject-kyc | Implemented, not visually verified | ownerRoomsNavigation | Directory tabs, search, property scope and KYC badges. | NOT VERIFIED (N1) |
| 11 | `11._resident_details/code.html` | Resident Details | ResidentsScreen + TenantPaymentHistory | Residents | /residents/search, /payments/ledger, /bookings | Implemented, not visually verified | ownerPaymentHistory | Stay, KYC, invoice and scoped ledger history. Profile links use booking IDs. | NOT VERIFIED (N1) |
| 12 | `12._resident_invitation/code.html` | Resident Invitation | ResidentsScreen | Residents | /residents/{id}/invitations, /residents/invitations | Implemented, not visually verified | ownerPortal | Invitation form, assigned bed choice and invitation management. Delivery comes from API. | NOT VERIFIED (N1) |
| 13 | `13._payments/code.html` | Payments | OwnerPaymentsScreen | OwnerPayments | /invoices/search, /payments/search, /payments/submissions | Implemented, not visually verified | verifiedRentPayment, ownerOperations | Deduplicated property invoices across pages, current server balances, month filters, retry and incremental display. Dashboard totals remain current. | NOT VERIFIED (N1) |
| 14 | `14._payment_details/code.html` | Payment Details | OwnerPaymentsScreen + TenantPaymentHistory | OwnerPayments | /payments/{id}/receipt, /payments/ledger | Implemented, not visually verified | ownerPaymentHistory | Receipt modal and scoped ledger, including paid invoices beyond the current payment page. | NOT VERIFIED (N1) |
| 15 | `15._record_payment/code.html` | Record Payment | OwnerPaymentsScreen | OwnerPayments | /payments | Blocked | ownerOperations | Selected invoice and balance, inline validation, payment evidence, cancel and submit footer. The record-payment DTO assigns the payment date on the server. A date override needs an approved API change. | Blocked by contract, no capture |
| 16 | `16._complaints_maintenance/code.html` | Complaints Maintenance | OwnerComplaintsScreen | OwnerComplaints | /complaints | Implemented, not visually verified | ownerOperations | Property totals, filters, search and issue summaries. | NOT VERIFIED (N1) |
| 17 | `17._complaint_details/code.html` | Complaint Details | OwnerComplaintsScreen | OwnerComplaints | /complaints/search, /complaints/{id}/status | Implemented, not visually verified | ownerOperations | Pinned resolution actions. Timeline includes creation, actual update and resolution times when available. No inferred time for intermediate stages. | NOT VERIFIED (N1) |
| 18 | `18._reports_analytics/code.html` | Reports Analytics | ReportsScreen | Reports | /owners/dashboard, /payments/ledger, /bookings/search | Implemented, not visually verified | ownerOperations | Ledger chart, occupancy, admissions and actual exits using the current Indian calendar month. Reservations excluded. | NOT VERIFIED (N1) |
| 19 | `19._notifications/code.html` | Notifications | OwnerNotifications | Notifications | /notifications | Implemented, not visually verified | verifiedRentPayment | Day sections, read filters, mark-all guard and notification destinations. | NOT VERIFIED (N1) |
| 20 | `20._account/code.html` | Account | OwnerProfileScreen | OwnerProfile | /owners/me, /notifications/preferences, /auth/logout | Implemented, not visually verified | ownerRoomsNavigation | Profile context, management links, app version and sign-out. | NOT VERIFIED (N1) |
| 21 | `21._account_settings/code.html` | Account Settings | OwnerProfileScreen | OwnerProfile | /owners/me, /notifications/preferences, /auth/logout | Blocked | ownerPortal | Pinned Save Changes, immediate alert switches, 1–30 day cadence and property billing link. Complaint and KYC preferences and a daily overdue charge have no matching settings contract. Keep the existing late-fee rule. | Blocked by contract, no capture |
| 22 | `22._logout_confirmation/code.html` | Logout Confirmation | OwnerWorkspace / LogoutPrompt | OwnerProfile / Drawer | /auth/logout | Implemented, not visually verified | backendOtpAuthFlow | Shared destructive dialog with Cancel, Android Back, failure and busy states. Tested cancel and confirm. | NOT VERIFIED (N1) |
| 23 | `23._app_states/code.html` | App States | EmptyState / ErrorBanner | Various | local | Implemented, not visually verified | ownerDashboardTelemetry | Existing empty, retry, pending and loading variants are embedded in real screens. | NOT VERIFIED (N1) |
| 24 | `24._leaving_residents/code.html` | Leaving Residents | LeavingResidentsScreen | LeavingResidents | /bookings/search | Implemented, not visually verified | ownerStay | Departure counters, forecast, review filters and stay search. | NOT VERIFIED (N1) |
| 25 | `25._move_out_details/code.html` | Move Out Details | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Notice, accommodation and financial context with occupancy caveat. | NOT VERIFIED (N1) |
| 26 | `26._notice_review_approval/code.html` | Notice Review Approval | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay/review | Implemented, not visually verified | ownerStay | Deadline, compliance and explicit review confirmation. | NOT VERIFIED (N1) |
| 27 | `27._request_date_change/code.html` | Request Date Change | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay/review | Blocked | ownerStay | Original and revised dates, restoration, reason and explicit direct approval warning. The review endpoint immediately approves the date. A pending tenant counterproposal requires a separate workflow. | Blocked by contract, no capture |
| 28 | `28._move_out_notice_policy/code.html` | Move Out Notice Policy | PropertiesScreen + LeavingResidentsScreen | Properties | /properties/{id}/rent-config | Implemented, not visually verified | ownerPortal | Linked selected property settings, deadline presets and policy preview. | NOT VERIFIED (N1) |
| 29 | `29._vacancy_calendar/code.html` | Vacancy Calendar | LeavingResidentsScreen | LeavingResidents | /bookings/search, /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Date selection and separate move-out and expected vacancy views. | NOT VERIFIED (N1) |
| 30 | `30._vacancy_forecast_room_preview/code.html` | Vacancy Forecast Room Preview | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/search, /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Current room inventory alongside conditional future dates. | NOT VERIFIED (N1) |
| 31 | `31._guided_checkout_settlement/code.html` | Guided Checkout Settlement | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/checkout, /bookings/{id}/stay/settle | Implemented, not visually verified | ownerStay | Inspection checklist, physical checkout and distinct settlement stages. | NOT VERIFIED (N1) |
| 32 | `32._completed_move_out_history/code.html` | Completed Move Out History | LeavingResidentsScreen | LeavingResidents | /bookings/search | Implemented, not visually verified | ownerStay | Completed stays, search and settlement status. | NOT VERIFIED (N1) |
| 35 | `35._rent_deposit_pro_rated_calculator/code.html` | Rent Deposit Pro Rated Calculator | ResidentsScreen | Residents | /bookings | Implemented, not visually verified | ownerStay | Existing integer-paise quote, joining-day choice, deposit and refundable portion. | NOT VERIFIED (N1) |
| 36 | `36._joining_payment_summary/code.html` | Joining Payment Summary | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Joining terms, charge, deposit and billing day. Future invoices remain server-owned. | NOT VERIFIED (N1) |
| 37 | `37._joining_payment_states_receipt/code.html` | Joining Payment States Receipt | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/{id}/stay/activate | Blocked | ownerStay | Recorded joining total, method and reference. Rent receipt linked through the stay transaction history. The backend provides a rent receipt and separate deposit evidence. A combined official joining receipt and reminder action need backend support. | Blocked by contract, no capture |
| 38 | `38._resident_financial_profile/code.html` | Resident Financial Profile | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/{id}/stay, /payments | Implemented, not visually verified | ownerStay | Stay terms, outstanding invoices and transaction history. | NOT VERIFIED (N1) |
| 39 | `39._monthly_rent_deposit_details/code.html` | Monthly Rent Deposit Details | LeavingResidentsScreen + StayPanels | LeavingResidents | /invoices/search, /payments/search, /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Property-scoped invoice and payment pages with retry. Rent due dates, outstanding balance, deposit and refund details. | NOT VERIFIED (N1) |
| 40 | `40._remove_resident_form_policy/code.html` | Remove Resident Form Policy | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/notice | Implemented, not visually verified | ownerStay | Removal timing, reason, remarks, notification preview and confirmation. | NOT VERIFIED (N1) |
| 41 | `41._removal_notification_audit_log/code.html` | Removal Notification Audit Log | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/{id}/stay | Blocked | ownerStay | Removal summary with property, scheduled departure, occupancy warning and recorded events. Stay events provide no delivery acknowledgement. A delivered indicator needs a notification delivery event. | Blocked by contract, no capture |
| 42 | `42._unified_checkout_deductions/code.html` | Unified Checkout Deductions | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay/settle | Implemented, not visually verified | ownerStay | Itemized deduction entry and review after physical checkout. | NOT VERIFIED (N1) |
| 43 | `43._final_settlement_calculator_scenarios/code.html` | Final Settlement Calculator Scenarios | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay/settle | Implemented, not visually verified | ownerStay | Separate refundable balance, net refund and additional dues. | NOT VERIFIED (N1) |
| 44 | `44._refund_recording_settlement_receipt/code.html` | Refund Recording Settlement Receipt | LeavingResidentsScreen | LeavingResidents | /bookings/{id}/stay/refund, /bookings/search | Blocked | ownerStay | Settlement summary with deposit, deductions, refund reference and recorded time when returned. Refund recording accepts a reference. Payout mode, payout date, notes and a separately issued settlement document need API support. | Blocked by contract, no capture |
| 45 | `45._historical_resident_stay_records/code.html` | Historical Resident Stay Records | LeavingResidentsScreen + StayPanels | LeavingResidents | /bookings/search, /bookings/{id}/stay | Implemented, not visually verified | ownerStay | Historical stay details, original terms and audit entries. | NOT VERIFIED (N1) |
| 46 | `46._splash_initial_frame/code.html` | Splash Initial Frame | SplashScreen | Splash | local | Implemented, not visually verified | ownerLayout | Retained initial native splash frame. | NOT VERIFIED (N1) |
| 47 | `47._splash_logo_entrance/code.html` | Splash Logo Entrance | SplashScreen | Splash | local | Implemented, not visually verified | Motion timing untested | Retained existing logo animation. Timing and motion untested. | NOT VERIFIED (N1) |
| 48 | `48._splash_completed_reveal/code.html` | Splash Completed Reveal | SplashScreen | Splash | local | Implemented, not visually verified | ownerLayout | Retained completed reveal and reduced-motion path. Test checks tagline presence only. | NOT VERIFIED (N1) |
| 49 | `49._login_grihasutra_kendra/code.html` | Login Grihasutra Kendra | MobileLoginScreen | MobileLogin | /auth/otp/request | Implemented, not visually verified | backendOtpAuthFlow | Retained responsive brand frame and owner sign-in sheet. | NOT VERIFIED (N1) |
| 50 | `50._sign_up_create_owner_account/code.html` | Sign Up Create Owner Account | MobileLoginScreen | OwnerRegistration | /auth/otp/request | Implemented, not visually verified | backendOtpAuthFlow | Retained registration fields, scroll layout and back control. | NOT VERIFIED (N1) |
| 51 | `51._otp_verification/code.html` | Otp Verification | OtpVerificationScreen | OtpVerification | /auth/otp/verify, /auth/otp/request | Implemented, not visually verified | backendOtpAuthFlow | Grouped masked phone and change action, flexible code cells and verify button. | NOT VERIFIED (N1) |
| 52 | `52._otp_invalid_expired/code.html` | Otp Invalid Expired | OtpVerificationScreen | OtpVerification | /auth/otp/verify, /auth/otp/request | Implemented, not visually verified | authFlow | Owner errors follow code cells. Backend and Firebase error handling preserved. | NOT VERIFIED (N1) |
| 53 | `53._otp_resend_available/code.html` | Otp Resend Available | OtpVerificationScreen | OtpVerification | /auth/otp/verify, /auth/otp/request | Implemented, not visually verified | backendOtpAuthFlow | Resend prompt with existing cooldown and submission guard. | NOT VERIFIED (N1) |
| 54 | `54._authentication_success/code.html` | Authentication Success | OwnerVerified | Owner | /auth/otp/verify, /auth/otp/request | Implemented, not visually verified | backendOtpAuthFlow | Scrollable verified state with existing authenticated redirect timing. | NOT VERIFIED (N1) |

## Outside owner scope

- 33 · Resident Submit Move Out Notice · `33._resident_submit_move_out_notice/code.html`
- 34 · Resident Move Out Notice Status · `34._resident_move_out_notice_status/code.html`

## Review evidence

The archive contains 54 HTML references and four supporting images. The 216 HTML renders cover 320, 360, 390 and 430 px. Remote icons and fonts may fall back. No Android screenshot pairs are available for these states.

- 01–12 · Reviewed property context, summary and action order, drawer, directory, room and assignment sequences. Header and footer slots keep controls outside scrolling forms when space allows. Long text, content overflow and real touch behavior need device review.
- 13–23 · Reviewed transaction and complaint ordering, report panels, account hierarchy, alerts and confirmation. Detail modals respect safe areas. The shared tab implementation listens for keyboard events. AppScreen uses a scroll fallback below 620 effective dp of height.
- 24–32 and 35–45 · Reviewed forecast, notice, joining, financial and checkout sequences. Sequential checks remain inline to keep the associated evidence visible. Sticky footer differences from Stitch remain on these long flows. Validate scrolling, keyboard clearance and system Back on Android.
- 46–54 · Reviewed splash, login, registration, OTP and verified-state composition. Motion, soft keyboard, auto-fill, text scaling and safe-area transitions need Android testing.

All 52 need an Android screenshot comparison. Tests use fixtures, with no live writes. See [checkpoint](OWNER_UI_IMPLEMENTATION_STATUS.md) for exact commands and results.

## Contract review of the six blocked references

Compared the numbered ZIP HTML files above with the owner TSX and Spring handlers. Paths omit the common API prefix. Each workflow already exposes the supported subset. The solutions below require product or backend approval. No unsupported action or invented status was added.

| Reference | Stitch screen | React Native frontend | Existing Spring Boot behavior | Missing capability | Proposed solution | Impact |
|---|---|---|---|---|---|---|
| 15 | Record Payment | OwnerPaymentsScreen.tsx selects an open invoice and collects payment evidence | POST /payments uses RecordPaymentRequest and PaymentService.recordPayment with paidAt set to Instant.now(). Tenant submission dates belong to another workflow. | Editable payment date and optional bank reference in Stitch | Retain server date and existing proof requirements. If backdating is approved, validate the effective date separately from the recording timestamp and agree on proof rules. | Audit history, reconciliation and date-based reports |
| 21 | Account Settings | OwnerProfileScreen.tsx edits reminders and links to property billing | GET/PUT /notifications/preferences supports due, overdue, payment and owner exception alerts plus overdueRepeatDays. PATCH /properties/{id}/rent-config configures grace and flat fee. RentAutomationService applies it once. | Complaint and KYC switches, daily fee | Define and persist independent preferences with dispatch support. Treat daily charges as a separate billing-policy decision. | Notification consent and amounts due |
| 27 | Request Date Change | LeavingResidentsScreen.tsx explicitly warns that review approves the revised date | PATCH /bookings/{id}/notice records notice. POST /bookings/{id}/stay/review calls StayService.review and approves immediately. | Pending proposal with tenant response | Add a pending revision and authorized accept/reject transitions, keeping the approved schedule until acceptance. | Vacancy forecasts, occupancy and settlement dates |
| 37 | Joining Payment States Receipt | LeavingResidentsScreen.tsx and StayPanels.tsx show actual joining records and rent receipt | GET /bookings/{id}/stay and POST under that path to confirm-joining and activate. StayService.activate records deposit separately and posts nonzero rent via PaymentService. GET /payments/{id}/receipt and /receipt/pdf cover rent. | Combined official document, joining payment progress and reminder | Issue a server receipt linked to both records, expose payment state and a deduplicated reminder action. | Receipt accuracy, duplicate notifications and deposit reconciliation |
| 41 | Removal Notification Audit Log | StayPanels.tsx StayLog shows recorded events within LeavingResidentsScreen.tsx | BookingService.giveNotice creates a notification. GET /bookings/{id}/stay returns StayService history with event, date and recordedAt. Notification read flags do not prove delivery. | Delivery acknowledgement tied to removal | Correlate notification and stay events with a provider acknowledgement and timestamp. Keep unknown delivery explicit. | Accuracy of tenant communication history |
| 44 | Refund Recording Settlement Receipt | LeavingResidentsScreen.tsx shows deductions, reference and recorded time | GET /bookings/{id}/stay and POST under that path to settle and refund. Evidence accepts a reference. The settlement-credit method belongs to incoming dues. | Payout method, actual payout date, notes and issued settlement receipt | Persist authorized payout evidence separately from the entry timestamp and issue a receipt from the finalized settlement. | Refund audit, disputes and duplicate payout risk |

## Release checks on 22 December 2026

Branch `main` tracking `origin/main`, HEAD `aba3e6efb89f8f69a1672bd7573e8b5105e7af70`. Initial short status contained 203 entries (133 modified, 22 deleted, 48 untracked, none staged). These are pre-existing changes. The checks use the working tree. No Git history or staging changes.

| Command (mobile unless specified) | Result |
|---|---|
| `npm.cmd run typecheck` | Baseline passed. Final passed, exit 0. |
| `npm.cmd test -- --runInBand` | Baseline 91/91 across 17 suites. Final 91/91 in 17 suites, 0 skipped after extending property filter checks. React act warnings remain. |
| `.\gradlew.bat :app:assembleDebug --no-daemon --max-workers=1` in mobile/android | Passed in 2m. 39 executed and 608 up to date. |
| `npm.cmd run export:android -- --no-bytecode --max-workers 1 --output-dir "$env:TEMP\gs-release-js"` | Exit 0, 3.32 MB JavaScript. Diagnostic only. |
| `npm.cmd run export:android -- --max-workers 1 --output-dir "$env:TEMP\gs-release-hermes"` | Exit 1, `Error: spawn UNKNOWN` in directlyBuildHermesBundleAsync at exportHermes.ts:104. Code Integrity 3077. |
| `mvn.cmd -f backend/pom.xml test` from root | Initially 89/90, one failure and zero errors or skips. After correcting test timing, 90/90 passed with zero skips in 2m 27s on in-memory H2. |

See [release checkpoint](OWNER_UI_IMPLEMENTATION_STATUS.md) for the failure analysis, full compiler evidence, APK identity, emulator inventory and test procedure.
