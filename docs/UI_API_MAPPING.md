# Stitch screen inventory

The 54 Kendra and 68 Tenant exports include alternate states. Each row identifies the nearest native implementation in mobile/src. API families are relative to /api/v1. A shared view can expose a flow without reproducing every design state. No screen has passed a device-to-reference visual comparison. See [implementation status](IMPLEMENTATION_STATUS.md) for tested behavior and blockers.

Portal | Screen | Action | Required Data | Existing API | Missing Logic | Required Changes | Implementation Status
---|---|---|---|---|---|---|---
Kendra | 01. owner home dashboard | Review occupancy and collections | property, billing month, balances | /owners/dashboard | Visual comparison | Check OwnerDashboardScreen | Native, unverified
Kendra | 02. navigation drawer | Navigate and switch property | session and properties | /properties | Visual comparison | Check OwnerWorkspace | Native, unverified
Kendra | 03. properties | Manage properties | address, amenities, billing defaults | /properties | Visual comparison | Check PropertiesScreen | Native, unverified
Kendra | 04. property details | Manage properties | address, amenities, billing defaults | /properties | Visual comparison | Check PropertiesScreen | Native, unverified
Kendra | 05. add property | Manage properties | address, amenities, billing defaults | /properties | Visual comparison | Check PropertiesScreen | Native, unverified
Kendra | 06. rooms beds | Manage rooms and beds | property, room, bed state | /rooms, /rooms/beds | Visual comparison | Check RoomsBedsScreen | Native, unverified
Kendra | 07. room details | Manage rooms and beds | property, room, bed state | /rooms, /rooms/beds | Visual comparison | Check RoomsBedsScreen | Native, unverified
Kendra | 08. add edit room | Manage rooms and beds | property, room, bed state | /rooms, /rooms/beds | Visual comparison | Check RoomsBedsScreen | Native, unverified
Kendra | 09. bed assignment | Reserve a bed | KYC, date, rent, deposit | /bookings | Visual comparison | Check ResidentsScreen | Native, unverified
Kendra | 10. residents | Search and review KYC | resident, proof suffix, status | /residents/search, /residents/{id}/verify-kyc, /residents/{id}/reject-kyc | Visual comparison | Check ResidentsScreen | Native, unverified
Kendra | 11. resident details | Search and review KYC | resident, proof suffix, status | /residents/search, /residents/{id}/verify-kyc, /residents/{id}/reject-kyc | Visual comparison | Check ResidentsScreen | Native, unverified
Kendra | 12. resident invitation | Invite, resend or revoke | mobile, profile, property, delivery | /residents/{id}/invitations, /residents/invitations | Visual comparison | Check ResidentsScreen | Native, unverified
Kendra | 13. payments | Review transfers or record credit | invoice, method, amount, reference | /payments, /payments/submissions | Visual comparison | Check OwnerPaymentsScreen | Native, unverified
Kendra | 14. payment details | Review transfers or record credit | invoice, method, amount, reference | /payments, /payments/submissions | Visual comparison | Check OwnerPaymentsScreen | Native, unverified
Kendra | 15. record payment | Review transfers or record credit | invoice, method, amount, reference | /payments, /payments/submissions | Visual comparison | Check OwnerPaymentsScreen | Native, unverified
Kendra | 16. complaints maintenance | Review and update tickets | property, ticket, status | /complaints | Visual comparison | Check OwnerComplaintsScreen | Native, unverified
Kendra | 17. complaint details | Review and update tickets | property, ticket, status | /complaints | Visual comparison | Check OwnerComplaintsScreen | Native, unverified
Kendra | 18. reports analytics | Review reports | occupancy and collections | /owners/dashboard, /payments/ledger | Visual comparison | Check ReportsScreen | Native, unverified
Kendra | 19. notifications | Read inbox | recipient and read state | /notifications | Visual comparison | Check NotificationsModal | Native, unverified
Kendra | 20. account | Manage account or end session | identity and preferences | /owners/me, /notifications/preferences, /auth/logout | Visual comparison | Check OwnerProfileScreen | Native, unverified
Kendra | 21. account settings | Manage account or end session | identity and preferences | /owners/me, /notifications/preferences, /auth/logout | Visual comparison | Check OwnerProfileScreen | Native, unverified
Kendra | 22. logout confirmation | Manage account or end session | identity and preferences | /owners/me, /notifications/preferences, /auth/logout | Visual comparison | Check OwnerProfileScreen | Native, unverified
Kendra | 23. app states | Retry or return | request state | local | Visual comparison | Check AppScreen | Native, unverified
Kendra | 24. leaving residents | Review or change departure | stay, date, notes | /bookings/{id}/stay/review | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 25. move out details | Review or change departure | stay, date, notes | /bookings/{id}/stay/review | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 26. notice review approval | Review or change departure | stay, date, notes | /bookings/{id}/stay/review | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 27. request date change | Review or change departure | stay, date, notes | /bookings/{id}/stay/review | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 28. move out notice policy | Review notice terms | property policy | /properties/{id}/rent-config | Visual comparison | Check PropertiesScreen | Native, unverified
Kendra | 29. vacancy calendar | Forecast vacancies | approved departures, bed | /bookings/search, /bookings/{id}/stay | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 30. vacancy forecast room preview | Forecast vacancies | approved departures, bed | /bookings/search, /bookings/{id}/stay | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 31. guided checkout settlement | Inspect and settle | checkout date, deductions | /bookings/{id}/checkout, /bookings/{id}/stay/settle | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 32. completed move out history | Inspect and settle | checkout date, deductions | /bookings/{id}/checkout, /bookings/{id}/stay/settle | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 33. resident submit move out notice | Submit or track tenant notice | requested date and reason | /bookings/{id}/notice | Tenant-only route | Check StayScreen | Partial
Kendra | 34. resident move out notice status | Submit or track tenant notice | requested date and reason | /bookings/{id}/notice | Tenant-only route | Check StayScreen | Partial
Kendra | 35. rent deposit pro rated calculator | Calculate joining quote | start date, rent, deposit, inclusion rule | /bookings | Visual comparison | Check ResidentsScreen | Native, unverified
Kendra | 36. joining payment summary | Confirm verified joining credit | reference, method, amount | /bookings/{id}/stay/activate | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 37. joining payment states receipt | Confirm verified joining credit | reference, method, amount | /bookings/{id}/stay/activate | Dedicated settlement or joining receipt | Check LeavingResidentsScreen | Partial
Kendra | 38. resident financial profile | Inspect terms and receipts | signed-in owner, agreement | /bookings/{id}/stay, /payments | Consolidated historical agreement view | Check LeavingResidentsScreen | Partial
Kendra | 39. monthly rent deposit details | Inspect terms and receipts | signed-in owner, agreement | /bookings/{id}/stay, /payments | Consolidated historical agreement view | Check LeavingResidentsScreen | Partial
Kendra | 40. remove resident form policy | Schedule owner removal | reason, date and notes | /bookings/{id}/notice | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 41. removal notification audit log | Schedule owner removal | reason, date and notes | /bookings/{id}/notice | Dedicated audit layout | Check LeavingResidentsScreen | Partial
Kendra | 42. unified checkout deductions | Review deductions and final balance | refundable principal and deductions | /bookings/{id}/stay/settle | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 43. final settlement calculator scenarios | Review deductions and final balance | refundable principal and deductions | /bookings/{id}/stay/settle | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 44. refund recording settlement receipt | Record paid refund and view history | reference and stay balances | /bookings/{id}/stay/refund, /bookings/search | Dedicated settlement or joining receipt | Check LeavingResidentsScreen | Partial
Kendra | 45. historical resident stay records | Record paid refund and view history | reference and stay balances | /bookings/{id}/stay/refund, /bookings/search | Visual comparison | Check LeavingResidentsScreen | Native, unverified
Kendra | 46. splash initial frame | Play brand reveal | supplied logo and motion preference | local | Visual comparison | Check SplashScreen | Native, unverified
Kendra | 47. splash logo entrance | Play brand reveal | supplied logo and motion preference | local | Visual comparison | Check SplashScreen | Native, unverified
Kendra | 48. splash completed reveal | Play brand reveal | supplied logo and motion preference | local | Visual comparison | Check SplashScreen | Native, unverified
Kendra | 49. login grihasutra kendra | Identify account and request OTP | phone, name, portal | /auth/otp/request | Visual comparison | Check MobileLoginScreen | Native, unverified
Kendra | 50. sign up create owner account | Identify account and request OTP | phone, name, portal | /auth/otp/request | Visual comparison | Check MobileLoginScreen | Native, unverified
Kendra | 51. otp verification | Verify code or resend | challenge, OTP | /auth/otp/verify, /auth/otp/request | Visual comparison | Check OtpVerificationScreen | Native, unverified
Kendra | 52. otp invalid expired | Verify code or resend | challenge, OTP | /auth/otp/verify, /auth/otp/request | Visual comparison | Check OtpVerificationScreen | Native, unverified
Kendra | 53. otp resend available | Verify code or resend | challenge, OTP | /auth/otp/verify, /auth/otp/request | Visual comparison | Check OtpVerificationScreen | Native, unverified
Kendra | 54. authentication success | Verify code or resend | challenge, OTP | /auth/otp/verify, /auth/otp/request | Visual comparison | Check OwnerVerified | Native, unverified
Tenant | 00. welcome portal selection | Choose portal | session | local | Visual comparison | Check PortalScreen | Native, unverified
Tenant | 02. phone number login | Request OTP | mobile, invitation if new | /auth/otp/request | Visual comparison | Check MobileLoginScreen | Native, unverified
Tenant | 03. otp verification | Verify phone | challenge, OTP, invitation if new | /auth/otp/verify | Visual comparison | Check OtpVerificationScreen | Native, unverified
Tenant | 04. invitation link verification | Validate invitation | phone, single-use code, expiry | /auth/invitations/verify | Visual comparison | Check MobileLoginScreen | Native, unverified
Tenant | 04b. invitation invalid expired | Validate invitation | phone, single-use code, expiry | /auth/invitations/verify | Visual comparison | Check MobileLoginScreen | Native, unverified
Tenant | 05. invitation details | Validate invitation | phone, single-use code, expiry | /auth/invitations/verify | Only phone and code verified before login | Check MobileLoginScreen | Partial
Tenant | 06. personal information | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Visual comparison | Check ResidentProfileScreen | Native, unverified
Tenant | 07. kyc submission | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 08. kyc verification pending | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 09. kyc success | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 10. kyc rejected | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 11. re submit kyc | Review profile or submit KYC | contact, proof type and suffix, review | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 12. resident financial terms | Review terms and joining total | date, room, agreement, proration | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 13. accommodation details | Review terms and joining total | date, room, agreement, proration | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 14. joining date confirmation | Review terms and joining total | date, room, agreement, proration | /bookings/{id}/stay/confirm-joining | Visual comparison | Check StayScreen | Native, unverified
Tenant | 15. pro rated rent breakdown | Review terms and joining total | date, room, agreement, proration | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 16. joining payment summary | Review terms and joining total | date, room, agreement, proration | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 17. payment method | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 18. payment pending | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 19. payment verification | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 20. payment failure | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 21. payment success | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 22. joining receipt | Review joining payment status | reservation, due amount, verified credit | /bookings/{id}/stay | Owner verifies joining credit manually, separate tenant checkout pending | Check StayScreen | Partial
Tenant | 23. home dashboard | Review balance and stay | room, invoice, recent activity | /residents/me/dashboard | Visual comparison | Check ResidentHomeScreen | Native, unverified
Tenant | 23b. home dashboard rent paid | Review balance and stay | room, invoice, recent activity | /residents/me/dashboard | Visual comparison | Check ResidentHomeScreen | Native, unverified
Tenant | 23c. home dashboard rent overdue | Review balance and stay | room, invoice, recent activity | /residents/me/dashboard | Visual comparison | Check ResidentHomeScreen | Native, unverified
Tenant | 23d. home dashboard no active stay | Review balance and stay | room, invoice, recent activity | /residents/me/dashboard | Visual comparison | Check ResidentHomeScreen | Native, unverified
Tenant | 24. my room | Inspect room and accommodation | room, property, amenities | /residents/me/room, /bookings | Visual comparison | Check MyRoomScreen | Native, unverified
Tenant | 24b. historical stay view | Inspect room and accommodation | room, property, amenities | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 25. property amenity details | Inspect room and accommodation | room, property, amenities | /residents/me/room, /bookings | Visual comparison | Check MyRoomScreen | Native, unverified
Tenant | 26. resident profile | Review account and settings | profile and preferences | /residents/me | Visual comparison | Check ResidentProfileScreen | Native, unverified
Tenant | 27. account settings | Review account and settings | profile and preferences | /residents/me | Visual comparison | Check ResidentProfileScreen | Native, unverified
Tenant | 28. payments overview | Inspect invoice and submit UTR | balance, verified UPI, transaction ref | /payments/resident/checkout-details/{id}, /payments/submissions | Visual comparison | Check MyPaymentsScreen | Native, unverified
Tenant | 29. current rent details | Inspect invoice and submit UTR | balance, verified UPI, transaction ref | /payments/resident/checkout-details/{id}, /payments/submissions | Visual comparison | Check MyPaymentsScreen | Native, unverified
Tenant | 30. monthly payment history | Review payment and receipt | records, payment status, PDF | /payments/search, /payments/documents | Visual comparison | Check PaymentHistoryScreen | Native, unverified
Tenant | 30b. payment history empty state | Review payment and receipt | records, payment status, PDF | /payments/search, /payments/documents | Visual comparison | Check PaymentHistoryScreen | Native, unverified
Tenant | 31. payment details | Review payment and receipt | records, payment status, PDF | /payments/search, /payments/documents | Visual comparison | Check PaymentHistoryScreen | Native, unverified
Tenant | 32. payment receipt | Review payment and receipt | records, payment status, PDF | /payments/search, /payments/documents | Visual comparison | Check PaymentHistoryScreen | Native, unverified
Tenant | 33. security deposit summary | Review deposit | paid and refundable principal | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 34. deposit details | Review deposit | paid and refundable principal | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 35. complaints dashboard | Raise and track complaints | category, description, status | /complaints | Visual comparison | Check ResidentComplaintsScreen | Native, unverified
Tenant | 35b. complaints empty state | Raise and track complaints | category, description, status | /complaints | Visual comparison | Check ResidentComplaintsScreen | Native, unverified
Tenant | 36. raise complaint | Raise and track complaints | category, description, status | /complaints | Visual comparison | Check ResidentComplaintsScreen | Native, unverified
Tenant | 37. complaint details | Raise and track complaints | category, description, status | /complaints | Visual comparison | Check ResidentComplaintsScreen | Native, unverified
Tenant | 38. complaint history | Raise and track complaints | category, description, status | /complaints | Visual comparison | Check ResidentComplaintsScreen | Native, unverified
Tenant | 39. complaint status timeline | Raise and track complaints | category, description, status | /complaints | Full ticket timeline | Check ResidentComplaintsScreen | Partial
Tenant | 40. request to leave pg | Submit or track departure | proposed date, reason, status | /bookings/{id}/notice, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 41. move out notice summary | Submit or track departure | proposed date, reason, status | /bookings/{id}/notice, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 42. move out request confirmation | Submit or track departure | proposed date, reason, status | /bookings/{id}/notice, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 43. move out request status | Submit or track departure | proposed date, reason, status | /bookings/{id}/notice, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 44. owner initiated removal notification | Review removal or checkout | notice, date, stay status | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 45. owner initiated removal details | Review removal or checkout | notice, date, stay status | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 46. scheduled removal details | Review removal or checkout | notice, date, stay status | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 47. checkout instructions | Review removal or checkout | notice, date, stay status | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 48. final checkout status | Review removal or checkout | notice, date, stay status | /bookings, /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 49. security deposit settlement | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 50. settlement breakdown | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 51. refund pending | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 52. refund confirmation | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 53. refund receipt | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Standalone refund PDF | Check StayScreen | Partial
Tenant | 54. additional amount due | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Manual credit via /bookings/{id}/stay/settlement-credit | Check StayScreen | Native, unverified
Tenant | 55. settlement completed | Inspect settlement and refund | deductions, due, paid reference | /bookings/{id}/stay | Visual comparison | Check StayScreen | Native, unverified
Tenant | 56. notifications centre | Read inbox | recipient and read state | /notifications | Visual comparison | Check NotificationsModal | Native, unverified
Tenant | 57. notification details | Read inbox | recipient and read state | /notifications | Visual comparison | Check NotificationsModal | Native, unverified
Tenant | 58. personal information editing | Review personal details or KYC | identity and KYC status | /residents/me | Visual comparison | Check ResidentProfileScreen | Native, unverified
Tenant | 59. kyc details | Review personal details or KYC | identity and KYC status | /residents/me | Manual proof suffix review only | Check ResidentProfileScreen | Partial
Tenant | 60. notification preferences | Set notification preferences | channel settings | /notifications/preferences | Visual comparison | Check ResidentProfileScreen | Native, unverified
Tenant | 61. logout confirmation | End session | session | /auth/logout | Visual comparison | Check ResidentProfileScreen | Native, unverified
Kendra | Bank details | Add, update, mask | Account and verification | /owners/me/bank | Approved banking design and external verification | Connect pgApi after Stitch generation | API implemented, UI blocked
Both | Gateway checkout | Retire | Historical orders | /payments/documents | Review unresolved historical orders | Preserve authenticated PDFs | Active checkout removed
