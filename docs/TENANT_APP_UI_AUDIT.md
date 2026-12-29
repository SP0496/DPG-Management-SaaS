# GrihaSutra Tenant UI audit

## Scope and reference

The 47 rows below count distinct user-visible destinations, dialogs and form modes. A sheet shared by two routes counts once. Root, Auth, Resident, ResidentStack and ResidentTabs are containers. The Tenant drawer wraps the stack. The stack starts on ResidentTabs with Home, My Room, Payments and Profile visible. Complaints is a fifth tab reached through Home, Profile or the drawer. The other stack entries are PaymentHistory, Announcements, FoodMenu, Notifications, Settings and Stay. Stay takes a booking ID and one of five views. The shared root can also show AppLock and SecuritySetupModal. OwnerRegistration belongs to Owner only.

Numbers refer to the supplied `stitch_grihasutra_resident_app (1).zip` HTML designs. Letter suffixes are state variants. Screens without an exported counterpart use the existing app or drawer tokens. TenantUI already defines #635BFF, #F5F7FA and #111827. The darker link color #463ED1 provides better white-text contrast on actions. The export guides hierarchy and content, while the app's actual data and permissions determine controls. No independent support route exists. Portal help is inline, and property contacts are on My Room.

| Evidence key | Surface | Route or parent | Reference | Data, forms and conditional states | Issues |
|---|---|---|---|---|---|
| splash | Startup | Root reveal | tokens | Shared Kendra branding, auth bootstrap, redirect | K |
| portal | Portal choice | Auth / Portal | 00 | Owner or Tenant selection | - |
| help | Portal help | Portal inline | 00 | Closed or expanded instructions | - |
| login | Phone login | Auth / MobileLogin | 02 | Empty, invalid, busy, error, cooldown, populated | - |
| invitation | Invitation | MobileLogin inline or invitation link | 04,04b,05 | Code, invalid or expired, checking, valid to OTP. No separate details route | - |
| otp | Verification | Auth / OtpVerification | 03 | Six digits, paste, change phone, resend countdown, resent, busy, failure | - |
| lock | App lock | Root / AppLock | tokens | Biometric, PIN, fallback, forgotten PIN OTP and reset, retry or sign out | - |
| setup | Security setup | Root / SecuritySetupModal | tokens | Biometric availability, PIN entry and confirmation, save or defer | - |
| drawer | Menu | Resident / ResidentStack drawer | drawer tokens | Current tab, avatar fallback, outstanding and complaint badges | D |
| drawerLogout | Logout dialog | Drawer / Logout | 61 | Cancel or Log Out | D |
| home | Dashboard | ResidentHome | 23,23b,23c,23d | Assigned, reserved, invitation acceptance, no stay, due, paid, overdue, verification, updates and past stays | T R |
| room | My Room | MyRoom | 24,13 | Assigned, unassigned, pending, revision decision or history, past stay pagination | T R |
| amenities | Property and amenities | MyRoom sheet | 25 | Facilities, empty amenities, contacts and features | S R |
| agreement | Financial terms | Stay / Agreement | 12–16 | Active or reserved, joining breakdown, personal info, KYC, confirming and pending owner confirmation | H R |
| payments | Payments | MyPayments | 28 | Due or empty, paid, pending and overdue filters, submissions, pagination | T R |
| rent | Rent breakdown | MyPayments sheet | 29 | Base, utility, fee, paid and due, invoice action | S R |
| method | Payment method | Home or MyPayments sheet | 17 | Checkout loading, unavailable beneficiary, bank or UPI, reference, amount, date and notes, retry | S R |
| verification | Payment verification | Payment method result | 18–21 | Pending, failed or confirmed, refresh | S R |
| paymentDetail | Payment details | MyPayments submission sheet | 31 | Status, reference and receipt availability | S R |
| history | Payment history | PaymentHistory | 30,30b | Search, no matches, empty, payments, documents, submissions, load more, download feedback | H R |
| receipt | Receipt preview | PaymentHistory sheet | 22,32 | Official record, download or system share chooser | S R |
| deposit | Security deposit | Stay / Deposit | 33,34 | Deposit status, amounts and settlement link | H R |
| notice | Move-out request | Stay / Notice | 40,43–46,48 | Date, reason, invalid, active, unavailable, notice under review or accepted, owner removal or closed | H R |
| summary | Notice review | Stay / Notice inline | 41,42 | Review, edit, submitting, error | H R |
| instructions | Checkout instructions | Stay / Notice sheet | 47 | Scheduled departure checklist | S |
| settlement | Settlement | Stay / Settlement or closed Notice | 49–52,54,55 | Pending, deductions, amount due, refund recorded or settled | H R |
| refund | Refund receipt | Stay sheet | 53 | Reference, amount and date when recorded | S R |
| past | Past stay | Stay / History | 24b | Completed stay and financial summary | H R |
| complaints | Complaints | ResidentComplaints | 35,35b | Counts, empty, no room, recent items, history and load failure | T B |
| form | Raise complaint | ResidentComplaints sheet | 36 | Category, title, description, priority, validation, busy, failure, photos unavailable | S |
| complaintHistory | Complaint history | ResidentComplaints inline | 38 | All, open, in progress, resolved, closed, no results and paging | T B |
| detail | Complaint details | ResidentComplaints sheet | 37 | Description, priority and owner update | S R |
| timeline | Status timeline | Complaint details toggle | 39 | Submitted, current and resolution date or pending | S R |
| notifications | Notifications | Notifications | 56 | All and topic filters, empty, unread, read and mark all | H |
| notificationDetail | Notification details | Notifications sheet | 57 | Message and destination link | S |
| profile | Profile | ResidentProfile | 26 | Identity, stay, service links, past stays and logout | T R |
| kyc | KYC details | Profile or Agreement sheet | 08–10,59 | Not submitted, masked, pending, rejected or verified | S R |
| kycEdit | ID details | KYC inline | 07,11 | Document choices, last four, validation, submit or resubmit, upload unavailable | S |
| settings | Account settings | Settings | 27 | Authentication, language, account and security controls | H R |
| edit | Personal information | Settings or Agreement sheet | 06,58 | Locked or editable name, occupation, address, emergency contact, validation and saving | S R |
| preferences | Notification preferences | Settings sheet | 60 | Load, retry, three switches and saving | S |
| pin | Set PIN | Settings / SecuritySettingsSection modal | tokens | PIN and confirmation, validation, save or cancel | H |
| changePin | Change PIN | Settings security modal | tokens | Current PIN, new PIN and confirmation, validation | H |
| forgotPin | Forgot PIN | Settings security modal | tokens | OTP request, verify, reset and confirm | H |
| logout | Account logout | ResidentProfile sheet | 61 | Cancel, hardware back or confirm | S R |
| announcements | Announcements | Announcements | tokens | Notice search, empty, urgent, populated and paging | H A |
| food | Weekly food menu | FoodMenu | tokens | Loading, empty, retry, weekly meals and optional snacks | H A |

## Common states and boundaries

- TenantUI Page reads PortalDataContext. It exposes initial loading, an error banner with retry, pull-to-refresh, then filled or empty content. Existing content can coexist with an error. Sheets use native Modal with Back and Close. Opening a sheet does not create a new stack route.
- Stay fetches additional details per booking, with a second loading indicator and unavailable or retry branch. Active, reserved, notice given and checked-out bookings gate the actions. Joining confirmation and the notice submission step are distinct from reviewing their values.
- Announcements and FoodMenu use AppScreen with their own loading, refresh, empty and error components. Search, paging and filters are implemented only where supported. Notifications can open target routes. Receipt sharing, PDF viewers, UPI selection and biometrics can hand off to OS surfaces.
- Authentication comprises the portal, login and invite forms, OTP and security recovery. The invitation deep link targets login. There is no standalone in-app camera, document upload, card payment, refund initiation or independent joining-payment wizard. The export's multiple statuses map to conditional views, not additional implemented routes.
- Existing residentPortal tests cover home, room, complaints, unassigned/error, joining, notice, settlement, invoice status, receipts and unavailable UPI. Auth, security and Owner suites are separate. See the implementation and visual QA reports for execution results. A test fixture in Jest does not establish a phone PASS.
- See [priorities](TENANT_APP_UI_FIX_PRIORITY.md) for issue codes and [visual QA](TENANT_APP_VISUAL_QA_REPORT.md) for per-surface evidence, status and gaps.
