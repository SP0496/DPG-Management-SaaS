# Tenant visual QA

## Evidence rules

The physical Motorola Edge 50 Fusion ZA222NB83B ran the debug client with the workspace Metro bundle. The H2 test profile was bound to loopback. No emulator, live OTP, external transfer or real notification was used. Status bars are masked. All account data shown is synthetic. The PNGs are local and ignored by Git.

Evidence root is `D:/DPG-Management-SaaS/local-diagnostics/tenantQA/`. The table uses file stems. For example, `after/320-1.5/home.png` is Home at 320 dp and font 1.5. Suffixes `-end` and `-scroll` indicate additional scroll positions and do not guarantee the bottom. Before captures use `before/<key>.png` at the original settings unless marked large. Most before images use 432 dp, with additional narrow captures at 320 dp and 1.5. They do not constitute an eight-way before matrix.

PASS covers the pictured state only. Unpictured variants, including loading, refreshing, service errors, unavailable permissions and transitions that require external effects, are BLOCKED unless specifically evidenced. Source inspection and Jest are separate. There was no full manual pixel comparison of every PNG or screen-reader session. A missing before image is explicitly shown.

| Target dp | Requested density | Font | Active configuration | PNGs |
|---|---|---|---|---|
| 320 | 540 | 1.0 | 320 dp at 1.0 | 61 |
| 320 | 540 | 1.5 | 320 dp at 1.5 | 62 |
| 360 | 480 | 1.0 | 360 dp at 1.0 | 61 |
| 360 | 480 | 1.5 | 360 dp at 1.5 | 61 |
| 390 | 443 | 1.0 | 390 dp at 1.0 | 61 |
| 390 | 443 | 1.5 | 390 dp at 1.5 | 61 |
| 430 | 402 | 1.0 | 430 dp at 1.0 | 61 |
| 430 | 402 | 1.5 | 430 dp at 1.5 | 61 |

Density was rounded to an integer. Android reported the target width, density and font in the running activity configuration after relaunch. See local logs full.log, recapture.log, recheck.log, auth.log, empty2.log, empty3.log, lastroom.log and reveal.log. An overlay interrupted capture. Affected files were discarded and the missing views retaken. The diagnostic scripts restored the original settings in finally blocks.

## Results

| Surface | Route | Before key | After key | Configurations | Status | Pictured state and limitations |
|---|---|---|---|---|---|---|
| Startup | Root reveal | — | splash | 8/8 | NEEDS DESIGN CONFIRMATION | Kendra wordmark before portal selection. Timing of the captured frame varies. |
| Portal choice | Auth / Portal | — | portal | 8/8 | PASS | Shared choice, Tenant route opens. Scroll to second card at large scale. |
| Portal help | Portal inline | help | help | 8/8 | PASS | Expanded inline, then collapsed. |
| Phone login | Auth / MobileLogin | login | login | 8/8 | PASS | Mock OTP login. Cooldown banner captured before. No real SMS. |
| Invitation | MobileLogin inline or invitation link | invitation | invitation | 8/8 | PASS | Inline form. Live invite verification and expired link blocked on phone. |
| Verification | Auth / OtpVerification | otp | otp | 8/8 | PASS | Empty verification, masked number and resend timer. Successful mock login checked separately. |
| App lock | Root / AppLock | — | — | 0/8 | BLOCKED | Enabling or resetting a device lock would change security settings. |
| Security setup | Root / SecuritySetupModal | — | — | 0/8 | BLOCKED | Not presented in the test session. No security enrollment. |
| Menu | Resident / ResidentStack drawer | drawer + drawer-large | drawer | 8/8 | PASS | Open, scroll and navigate. Account info is synthetic. |
| Logout dialog | Drawer / Logout | — | drawerLogout | 8/8 | PASS | Android Back dismisses the native alert. |
| Dashboard | ResidentHome | home + narrow | home | 8/8 | PASS | Active with rent due and no active stay. Reserved, overdue and fully paid variants blocked. |
| My Room | MyRoom | room | room | 8/8 | PASS | Assigned and unassigned. No proposed rent revision. |
| Property and amenities | MyRoom sheet | amenities | amenities | 8/8 | PASS | No amenities in test property. Owner contact was not called. |
| Financial terms | Stay / Agreement | agreement | agreement | 8/8 | PASS | Active terms and breakdown. Joining confirmation blocked. |
| Payments | MyPayments | payments | payments | 8/8 | PASS | Open balance, partial test receipt and no invoices. External money movement blocked. |
| Rent breakdown | MyPayments sheet | rent | rent | 8/8 | PASS | Invoice detail only. No payment submitted. |
| Payment method | Home or MyPayments sheet | method | method | 8/8 | PASS | Beneficiary unavailable. Reference form only. No external intent. |
| Payment verification | Payment method result | — | — | 0/8 | BLOCKED | No pending or rejected reference. No UPI or bank action. |
| Payment details | MyPayments submission sheet | — | — | 0/8 | BLOCKED | No submitted transfer reference. Cash receipt tested separately. |
| Payment history | PaymentHistory | history | history | 8/8 | PASS | Empty and H2 receipt after. No external document sharing. |
| Receipt preview | PaymentHistory sheet | — | receipt | 8/8 | PASS | Official H2 cash record. No share, print or export. |
| Security deposit | Stay / Deposit | deposit | deposit | 8/8 | PASS | Paid fixture. No financial change from the phone. |
| Move-out request | Stay / Notice | notice | notice | 8/8 | PASS | Opened, scrolled and focused date. No submission. |
| Notice review | Stay / Notice inline | — | summary | 8/8 | PASS | Test date and reason. Review only. No owner action. |
| Checkout instructions | Stay / Notice sheet | — | — | 0/8 | BLOCKED | Requires an accepted departure. No notice submitted. |
| Settlement | Stay / Settlement or closed Notice | settlement | settlement | 8/8 | PASS | Active-stay waiting state. Post-checkout amounts blocked. |
| Refund receipt | Stay sheet | — | — | 0/8 | BLOCKED | Requires a recorded refund. No refund action taken. |
| Past stay | Stay / History | — | — | 0/8 | BLOCKED | No completed historical booking. No checkout performed. |
| Complaints | ResidentComplaints | complaints + complaints-large | complaints | 8/8 | PASS | Synthetic open complaint and empty list. No live dispatch. |
| Raise complaint | ResidentComplaints sheet | form | form | 8/8 | PASS | Category, priority, title, description and submit area. Not submitted on phone. |
| Complaint history | ResidentComplaints inline | complaintHistory (large) | complaintHistory | 8/8 | PASS | All filter, empty list and Android Back. Closed and resolved records blocked. |
| Complaint details | ResidentComplaints sheet | detail (large) | detail | 8/8 | PASS | Open case. No resolution notes. |
| Status timeline | Complaint details toggle | timeline (large) | timeline | 8/8 | PASS | Submitted and open. Resolution pending. |
| Notifications | Notifications | notifications | notifications | 8/8 | PASS | Test invoice, invitation and empty Payments filter. No real push. |
| Notification details | Notifications sheet | — | notificationDetail | 8/8 | PASS | Read a test invoice message. No external action. |
| Profile | ResidentProfile | profile | profile | 8/8 | PASS | Synthetic identity and stay. Account menu reachable below fold. |
| KYC details | Profile or Agreement sheet | kyc | kyc | 8/8 | PASS | Not submitted. Verified, rejected and pending variants blocked. |
| ID details | KYC inline | kyc-end | kyc-end | 8/8 | PASS | Shown inside KYC. No real ID supplied. |
| Account settings | Settings | settings | settings | 8/8 | PASS | Not configured. No biometric toggle. |
| Personal information | Settings or Agreement sheet | edit | edit | 8/8 | PASS | Editable identity and address. No save. Verified lock variant blocked. |
| Notification preferences | Settings sheet | preferences | preferences | 8/8 | PASS | Three test switches. No changes or notifications. |
| Set PIN | Settings / SecuritySettingsSection modal | — | pin | 8/8 | PASS | Empty form. Closed with Back. No PIN set. |
| Change PIN | Settings security modal | — | — | 0/8 | BLOCKED | Requires configured local PIN. |
| Forgot PIN | Settings security modal | — | — | 0/8 | BLOCKED | Requires configured security and OTP recovery. Not requested on device. |
| Account logout | ResidentProfile sheet | logout | logout | 8/8 | PASS | Cancel via Back, then confirm in a separate logout check. |
| Announcements | Announcements | announcements | announcements | 8/8 | PASS | Empty search/list. Urgent and populated variants not captured. |
| Weekly food menu | FoodMenu | food | food | 8/8 | PASS | Populated week and scroll. Empty menu not captured. |

## Evidence index and remaining gaps

- **37 PASS, 9 BLOCKED, 1 NEEDS DESIGN CONFIRMATION**. The full matrix contains 489 PNGs. Each configuration has 61 images. The additional scrolled invitation capture is in 320-1.5. An additional signed-out portal image is after/signed-out.png. The 44 before images and five Owner regression images are separate.
- Each configuration also includes home-empty, room-empty, payments-empty, history-empty, complaints-empty, complaintHistory-empty and notifications-empty. These came from a second, unassigned test account. The drawer-payments image checks the selected tab. The notice-keyboard image shows the date field with the keyboard up. Summary shows a review without submission. Other keyboards and all intermediate scroll positions were not exhaustively captured.
- Contact sheets in review/ summarize the main run. The original PNGs are authoritative. The 320-1.5 amenities frame was recaptured after an overlay check. The 360-1.5 invoice list was recaptured after status label cleanup. A late assertion checked for the portal too early after a second logout. The portal appeared on recheck and the subsequent Owner login succeeded.
- Android Back was exercised on native stack screens, sheets, complaint history, the PIN form and the drawer logout alert. Confirmed logout returned to the portal. The test profile accepts mock OTP challenges only. No lock enrollment, forgot-PIN request, payment submission, notice submission, KYC submission, external sharing or real messages were performed.
- The primary gaps are the nine BLOCKED entries above. Additional state gaps include initial loading, API outages, invitation expiry, accepted departures, pending onboarding, verified identity, urgent announcements and fully paid or overdue rent. Jest exercises some of these branches. No test-only UI was added to force them.
