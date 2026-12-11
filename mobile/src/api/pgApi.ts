import { apiBlobRequest, apiRequest, apiTextRequest, buildQueryString } from './apiClient';
import { normalizePropertyAmenities } from '../utils/displayFormatters';
import {
  AnnouncementItem,
  AnnouncementPriority,
  BedItem,
  BedStatus,
  BookingItem,
  BookingStatus,
  ComplaintCategory,
  ComplaintItem,
  ComplaintPriority,
  ComplaintStatus,
  DepositStatus,
  FoodMenuDay,
  GatewayPaymentMethod,
  GatewayPaymentOrder,
  GatewayPaymentSummary,
  GatewayRefundItem,
  InvitationStatus,
  InvoiceItem,
  MonthlyGenerationResult,
  NotificationItem,
  NotificationPreferences,
  OwnerDashboardStats,
  OwnerGatewayStatus,
  OwnerProfile,
  PagedResponse,
  PaymentDocumentItem,
  PaymentMethod,
  PaymentReceiptData,
  PaymentRecordItem,
  PaymentSubmissionItem,
  PaymentSubmissionStatus,
  PropertyItem,
  PropertyType,
  RentLedgerEntry,
  RentRevisionItem,
  RentStatus,
  ResidentAssignedRoom,
  ResidentCheckoutDetails,
  ResidentDashboardData,
  ResidentInvitationItem,
  ResidentItem,
  RoomItem,
  SharingType,
} from '../types/domain';

export const pgApi = {
  // Owner Profile & Live Dashboard
  getOwnerDashboard: (propertyId?: string) =>
    apiRequest<OwnerDashboardStats>(`/owners/dashboard${buildQueryString({ propertyId })}`),
  getOwnerProfile: () => apiRequest<OwnerProfile>('/owners/me'),
  updateOwnerProfile: (payload: {
    businessName: string;
    panNumber?: string;
    gstNumber?: string;
    supportPhone?: string;
    supportEmail?: string;
    address?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    upiId?: string;
    upiPayeeName?: string;
    bankAccountHolder?: string;
    bankName?: string;
    bankAccountNumber?: string;
    bankIfscCode?: string;
    settlementAccountMasked?: string;
  }) => apiRequest<OwnerProfile>('/owners/me', { method: 'PUT', body: payload }),

  // Properties CRUD & Search & Rent Config
  searchProperties: (params: { search?: string; page?: number; size?: number }) =>
    apiRequest<PagedResponse<PropertyItem>>(`/properties/search${buildQueryString(params)}`),
  listProperties: () => apiRequest<PropertyItem[]>('/properties'),
  createProperty: (payload: {
    name: string;
    propertyType: PropertyType;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    state: string;
    postalCode: string;
    emergencyContact: string;
    defaultBillingDay: number;
    gracePeriodDays: number;
    lateFeeAmount: number;
    amenities?: string;
  }) => apiRequest<PropertyItem>('/properties', { method: 'POST', body: payload }),
  updateProperty: (
    id: string,
    payload: {
      name: string;
      propertyType: PropertyType;
      addressLine1: string;
      addressLine2?: string;
      city: string;
      state: string;
      postalCode: string;
      emergencyContact: string;
      defaultBillingDay: number;
      gracePeriodDays: number;
      lateFeeAmount: number;
      amenities?: string;
    }
  ) => apiRequest<PropertyItem>(`/properties/${id}`, { method: 'PUT', body: payload }),
  updatePropertyRentConfig: (
    id: string,
    payload: { defaultBillingDay: number; gracePeriodDays: number; lateFeeAmount: number }
  ) => apiRequest<PropertyItem>(`/properties/${id}/rent-config`, { method: 'PATCH', body: payload }),
  deactivateProperty: (id: string) => apiRequest<void>(`/properties/${id}`, { method: 'DELETE' }),

  // Rooms Floor-wise & Beds Management
  searchRooms: (params: {
    propertyId?: string;
    floorNumber?: number;
    search?: string;
    page?: number;
    size?: number;
  }) => apiRequest<PagedResponse<RoomItem>>(`/rooms/search${buildQueryString(params)}`),
  listRooms: (propertyId?: string) =>
    apiRequest<RoomItem[]>(`/rooms${buildQueryString({ propertyId })}`),
  createRoom: (payload: {
    propertyId: string;
    roomNumber: string;
    floorNumber: number;
    sharingType: SharingType;
    baseMonthlyRent: number;
    hasAttachedBathroom?: boolean;
    hasBalcony?: boolean;
  }) => apiRequest<RoomItem>('/rooms', { method: 'POST', body: payload }),
  addBed: (roomId: string, bedCode: string) =>
    apiRequest<BedItem>(`/rooms/${roomId}/beds`, { method: 'POST', body: { bedCode } }),
  listOwnerBeds: (params?: { propertyId?: string; status?: BedStatus }) =>
    apiRequest<BedItem[]>(`/rooms/beds${buildQueryString(params ?? {})}`),
  updateBedStatus: (bedId: string, status: BedStatus) =>
    apiRequest<BedItem>(`/rooms/beds/${bedId}/status`, { method: 'PATCH', body: { status } }),
  deleteBed: (bedId: string) => apiRequest<void>(`/rooms/beds/${bedId}`, { method: 'DELETE' }),

  // Residents Directory, Onboarding, KYC & Secure Invitations
  searchResidents: (params: {
    propertyId?: string;
    unassignedOnly?: boolean;
    kycVerified?: boolean;
    search?: string;
    page?: number;
    size?: number;
  }) => apiRequest<PagedResponse<ResidentItem>>(`/residents/search${buildQueryString(params)}`),
  onboardResident: (payload: {
    phone: string;
    fullName: string;
    email?: string;
    occupation?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    permanentAddress?: string;
    idProofType?: string;
    idProofLast4?: string;
  }) => apiRequest<ResidentItem>('/residents', { method: 'POST', body: payload }),
  verifyResidentKyc: (residentProfileId: string) =>
    apiRequest<ResidentItem>(`/residents/${residentProfileId}/verify-kyc`, { method: 'PATCH' }),
  generateInvitation: (
    residentProfileId: string,
    payload?: { propertyId?: string; expiresInHours?: number }
  ) =>
    apiRequest<ResidentInvitationItem>(`/residents/${residentProfileId}/invitations`, {
      method: 'POST',
      body: payload ?? { expiresInHours: 72 },
    }),
  searchInvitations: (params: {
    propertyId?: string;
    status?: InvitationStatus;
    search?: string;
    page?: number;
    size?: number;
  }) =>
    apiRequest<PagedResponse<ResidentInvitationItem>>(
      `/residents/invitations${buildQueryString(params)}`
    ),
  revokeInvitation: (invitationId: string) =>
    apiRequest<ResidentInvitationItem>(`/residents/invitations/${invitationId}/revoke`, {
      method: 'PATCH',
    }),

  // Bookings (Bed Allocation / Check-In, Rent Config, Notice, Check-Out)
  searchBookings: (params: {
    status?: BookingStatus;
    propertyId?: string;
    search?: string;
    page?: number;
    size?: number;
  }) => apiRequest<PagedResponse<BookingItem>>(`/bookings/search${buildQueryString(params)}`),
  listBookings: () => apiRequest<BookingItem[]>('/bookings'),
  createBooking: (payload: {
    residentId: string;
    bedId: string;
    checkInDate: string;
    agreedMonthlyRent: number;
    securityDepositAmount: number;
    depositStatus: DepositStatus;
    notes?: string;
  }) => apiRequest<BookingItem>('/bookings', { method: 'POST', body: payload }),
  updateBookingRent: (bookingId: string, payload: { agreedMonthlyRent: number; notes?: string }) =>
    apiRequest<BookingItem>(`/bookings/${bookingId}/rent`, { method: 'PATCH', body: payload }),
  giveBookingNotice: (
    bookingId: string,
    payload: { expectedCheckOutDate: string; notes?: string }
  ) => apiRequest<BookingItem>(`/bookings/${bookingId}/notice`, { method: 'PATCH', body: payload }),
  checkoutBooking: (
    bookingId: string,
    payload: { actualCheckOutDate?: string; depositStatus?: DepositStatus; notes?: string }
  ) => apiRequest<BookingItem>(`/bookings/${bookingId}/checkout`, { method: 'PATCH', body: payload }),

  // Rent Invoices, Batch Generation, Overdue Tracking
  searchInvoices: (params: {
    status?: RentStatus;
    overdueOnly?: boolean;
    propertyId?: string;
    search?: string;
    page?: number;
    size?: number;
  }) => apiRequest<PagedResponse<InvoiceItem>>(`/invoices/search${buildQueryString(params)}`),
  createInvoice: (payload: {
    bookingId: string;
    billingMonth: string;
    baseRent?: number;
    utilityCharges?: number;
    penaltyFee?: number;
    dueDate: string;
    notes?: string;
  }) => apiRequest<InvoiceItem>('/invoices', { method: 'POST', body: payload }),
  generateMonthlyInvoices: (payload: {
    billingMonth: string;
    propertyId?: string;
    utilityCharges?: number;
    notes?: string;
  }) =>
    apiRequest<MonthlyGenerationResult>('/invoices/generate-monthly', {
      method: 'POST',
      body: payload,
    }),
  markOverdueInvoices: () => apiRequest<InvoiceItem[]>('/invoices/mark-overdue', { method: 'POST' }),
  cancelInvoice: (invoiceId: string) =>
    apiRequest<InvoiceItem>(`/invoices/${invoiceId}/cancel`, { method: 'PATCH' }),

  // Cash & Manual Payments
  searchPayments: (params: {
    propertyId?: string;
    paymentMethod?: PaymentMethod;
    search?: string;
    page?: number;
    size?: number;
  }) => apiRequest<PagedResponse<PaymentRecordItem>>(`/payments/search${buildQueryString(params)}`),
  recordPayment: (payload: {
    invoiceId: string;
    paymentMethod: PaymentMethod;
    amount: number;
    idempotencyKey?: string;
    referenceNumber?: string;
    notes?: string;
  }) => apiRequest<PaymentRecordItem>('/payments', { method: 'POST', body: payload }),

  // Complaints
  searchComplaints: (params: {
    status?: ComplaintStatus;
    priority?: ComplaintPriority;
    propertyId?: string;
    search?: string;
    page?: number;
    size?: number;
  }) =>
    apiRequest<PagedResponse<ComplaintItem>>(`/complaints/search${buildQueryString(params)}`),
  createComplaint: (payload: {
    title: string;
    description: string;
    category: ComplaintCategory;
    priority: ComplaintPriority;
  }) => apiRequest<ComplaintItem>('/complaints', { method: 'POST', body: payload }),
  updateComplaintStatus: (
    complaintId: string,
    payload: { status: ComplaintStatus; resolutionNotes?: string }
  ) =>
    apiRequest<ComplaintItem>(`/complaints/${complaintId}/status`, {
      method: 'PATCH',
      body: payload,
    }),

  // Announcements
  searchAnnouncements: (params: {
    propertyId?: string;
    search?: string;
    page?: number;
    size?: number;
  }) =>
    apiRequest<PagedResponse<AnnouncementItem>>(`/announcements/search${buildQueryString(params)}`),
  createAnnouncement: (payload: {
    propertyId?: string;
    title: string;
    content: string;
    priority: AnnouncementPriority;
  }) => apiRequest<AnnouncementItem>('/announcements', { method: 'POST', body: payload }),
  deactivateAnnouncement: (announcementId: string) =>
    apiRequest<void>(`/announcements/${announcementId}/deactivate`, { method: 'PATCH' }),

  // Payment Receipts, Invoices & PDF Documents
  getPaymentReceipt: (paymentId: string) =>
    apiRequest<PaymentReceiptData>(`/payments/${paymentId}/receipt`),
  downloadPaymentReceiptHtml: (paymentId: string) =>
    apiTextRequest(`/payments/${paymentId}/receipt/download`),
  downloadInvoicePdf: (invoiceId: string, inline = false) =>
    apiBlobRequest(`/invoices/${invoiceId}/pdf${inline ? '?inline=true' : ''}`),
  downloadPaymentInvoicePdf: (paymentId: string, inline = false) =>
    apiBlobRequest(`/payments/${paymentId}/invoice/pdf${inline ? '?inline=true' : ''}`),
  downloadPaymentReceiptPdf: (paymentId: string, inline = false) =>
    apiBlobRequest(`/payments/${paymentId}/receipt/pdf${inline ? '?inline=true' : ''}`),
  downloadSubmissionInvoicePdf: (submissionId: string, inline = false) =>
    apiBlobRequest(`/payments/submissions/${submissionId}/invoice/pdf${inline ? '?inline=true' : ''}`),
  downloadSubmissionReceiptPdf: (submissionId: string, inline = false) =>
    apiBlobRequest(`/payments/submissions/${submissionId}/receipt/pdf${inline ? '?inline=true' : ''}`),
  downloadGatewayOrderInvoicePdf: (orderId: string, inline = false) =>
    apiBlobRequest(`/payments/gateway/orders/${orderId}/invoice/pdf${inline ? '?inline=true' : ''}`),
  downloadGatewayOrderReceiptPdf: (orderId: string, inline = false) =>
    apiBlobRequest(`/payments/gateway/orders/${orderId}/receipt/pdf${inline ? '?inline=true' : ''}`),
  listPaymentDocuments: (propertyId?: string) =>
    apiRequest<PaymentDocumentItem[]>(`/payments/documents${buildQueryString({ propertyId })}`),
  listPaymentDocumentsForPayment: (paymentId: string) =>
    apiRequest<PaymentDocumentItem[]>(`/payments/documents/by-payment/${paymentId}`),
  listPaymentDocumentsForOrder: (orderId: string) =>
    apiRequest<PaymentDocumentItem[]>(`/payments/documents/by-order/${orderId}`),
  downloadPaymentDocumentPdf: (documentId: string, inline = false) =>
    apiBlobRequest(`/payments/documents/${documentId}/pdf${inline ? '?inline=true' : ''}`),
  retryPendingDocuments: () =>
    apiRequest<{ recoveredCount: number }>('/payments/documents/retry-pending', {
      method: 'POST',
    }),

  // Easebuzz Gateway Checkout, Verification, Refunds & Slices Reconciliation
  getGatewayPaymentSummary: (invoiceId: string) =>
    apiRequest<GatewayPaymentSummary>(`/payments/gateway/resident/summary/${invoiceId}`),
  createGatewayOrder: (payload: {
    invoiceId: string;
    paymentMethod: GatewayPaymentMethod;
    upiApp?: string;
    idempotencyKey: string;
  }) =>
    apiRequest<GatewayPaymentOrder>('/payments/gateway/orders', {
      method: 'POST',
      body: payload,
    }),
  notifyGatewayOrderReturn: (
    orderId: string,
    payload: { outcomeHint: 'RETURNED' | 'CANCELLED' | 'FAILED'; reason?: string }
  ) =>
    apiRequest<GatewayPaymentOrder>(`/payments/gateway/orders/${orderId}/return`, {
      method: 'POST',
      body: payload,
    }),
  listGatewayOrders: (propertyId?: string) =>
    apiRequest<GatewayPaymentOrder[]>(`/payments/gateway/orders${buildQueryString({ propertyId })}`),
  getGatewayOrder: (orderId: string, sync = true) =>
    apiRequest<GatewayPaymentOrder>(`/payments/gateway/orders/${orderId}?sync=${sync ? 'true' : 'false'}`),
  syncGatewayOrder: (orderId: string) =>
    apiRequest<GatewayPaymentOrder>(`/payments/gateway/orders/${orderId}/sync`, {
      method: 'POST',
    }),
  getGatewayOrderReceipt: (orderId: string) =>
    apiRequest<PaymentReceiptData>(`/payments/gateway/orders/${orderId}/receipt`),
  initiateGatewayRefund: (orderId: string, payload: { amount?: number; reason: string }) =>
    apiRequest<GatewayRefundItem>(`/payments/gateway/orders/${orderId}/refund`, {
      method: 'POST',
      body: payload,
    }),
  listGatewayRefunds: (orderId: string) =>
    apiRequest<GatewayRefundItem[]>(`/payments/gateway/orders/${orderId}/refunds`),
  reconcileGatewayOrders: () =>
    apiRequest<GatewayPaymentOrder[]>('/payments/gateway/reconcile', {
      method: 'POST',
    }),
  getOwnerGatewayStatus: () => apiRequest<OwnerGatewayStatus>('/owners/me/gateway-status'),
  updateOwnerGatewayConfig: (payload: {
    gatewaySubMerchantId?: string;
    gatewaySplitLabel?: string;
    gatewayKycStatus?: string;
    gatewaySlicesEnabled?: boolean;
    gatewayOnboardingNotes?: string;
  }) =>
    apiRequest<OwnerGatewayStatus>('/owners/me/gateway-config', {
      method: 'PUT',
      body: payload,
    }),

  // Verified Direct Rent Payments & Owner Reconciliation
  getResidentCheckoutDetails: (invoiceId: string) =>
    apiRequest<ResidentCheckoutDetails>(`/payments/resident/checkout-details/${invoiceId}`),
  submitDirectPayment: (payload: {
    invoiceId: string;
    paymentMethod: PaymentMethod;
    amount?: number;
    utrReference: string;
    payerUpiId?: string;
    payerName?: string;
    bankName?: string;
    paymentDate?: string;
    idempotencyKey: string;
    notes?: string;
  }) => apiRequest<PaymentSubmissionItem>('/payments/submissions', { method: 'POST', body: payload }),
  listPaymentSubmissions: (params?: {
    propertyId?: string;
    floorNumber?: number;
    roomNumber?: string;
    residentId?: string;
    billingMonth?: string;
    status?: PaymentSubmissionStatus;
    search?: string;
  }) =>
    apiRequest<PaymentSubmissionItem[]>(
      `/payments/submissions${buildQueryString(params ?? {})}`
    ),
  getPaymentSubmission: (submissionId: string) =>
    apiRequest<PaymentSubmissionItem>(`/payments/submissions/${submissionId}`),
  confirmPaymentSubmission: (submissionId: string, remarks?: string) =>
    apiRequest<PaymentSubmissionItem>(`/payments/submissions/${submissionId}/confirm`, {
      method: 'POST',
      body: remarks ? { remarks } : {},
    }),
  rejectPaymentSubmission: (submissionId: string, reason: string) =>
    apiRequest<PaymentSubmissionItem>(`/payments/submissions/${submissionId}/reject`, {
      method: 'POST',
      body: { reason },
    }),
  getRentLedger: (params?: {
    propertyId?: string;
    floorNumber?: number;
    roomNumber?: string;
    residentId?: string;
    billingMonth?: string;
    status?: string;
    search?: string;
  }) => apiRequest<RentLedgerEntry[]>(`/payments/ledger${buildQueryString(params ?? {})}`),

  // Notifications, Preferences & FCM Device Tokens
  listNotifications: () => apiRequest<NotificationItem[]>('/notifications'),
  getUnreadNotificationCount: () => apiRequest<number>('/notifications/unread-count'),
  markNotificationRead: (notificationId: string) =>
    apiRequest<NotificationItem>(`/notifications/${notificationId}/read`, { method: 'PATCH' }),
  markAllNotificationsRead: () =>
    apiRequest<number>('/notifications/read-all', { method: 'PATCH' }),
  getNotificationPreferences: () =>
    apiRequest<NotificationPreferences>('/notifications/preferences'),
  updateNotificationPreferences: (payload: {
    dueRemindersEnabled?: boolean;
    overdueRemindersEnabled?: boolean;
    paymentAlertsEnabled?: boolean;
    ownerExceptionAlertsEnabled?: boolean;
    overdueRepeatDays?: number;
  }) =>
    apiRequest<NotificationPreferences>('/notifications/preferences', {
      method: 'PUT',
      body: payload,
    }),
  registerDeviceToken: (payload: { token: string; platform?: 'ANDROID' | 'IOS'; appVersion?: string }) =>
    apiRequest<void>('/notifications/device-tokens', { method: 'POST', body: payload }),
  deactivateDeviceToken: (token: string) =>
    apiRequest<void>(`/notifications/device-tokens/${encodeURIComponent(token)}`, {
      method: 'DELETE',
    }),

  // Fixed-Rent Revision Agreements
  listRentRevisions: (propertyId?: string) =>
    apiRequest<RentRevisionItem[]>(`/bookings/rent-revisions${buildQueryString({ propertyId })}`),
  proposeRentRevision: (
    bookingId: string,
    payload: { proposedMonthlyRent: number; effectiveDate: string; reason?: string }
  ) =>
    apiRequest<RentRevisionItem>(`/bookings/${bookingId}/rent-revisions`, {
      method: 'POST',
      body: payload,
    }),
  respondRentRevision: (revisionId: string, payload: { accept: boolean; remarks?: string }) =>
    apiRequest<RentRevisionItem>(`/bookings/rent-revisions/${revisionId}/respond`, {
      method: 'POST',
      body: payload,
    }),

  // Weekly Food Menu (DB-backed)
  getWeeklyFoodMenu: (propertyId?: string) =>
    apiRequest<FoodMenuDay[]>(`/food-menu${buildQueryString({ propertyId })}`),
  upsertFoodMenuDay: (payload: {
    propertyId?: string;
    dayOfWeek: string;
    breakfast: string;
    lunch: string;
    dinner: string;
    snacks?: string;
  }) => apiRequest<FoodMenuDay>('/food-menu', { method: 'PUT', body: payload }),

  // Resident Self Endpoints
  getResidentDashboard: async () => {
    const dashboard = await apiRequest<ResidentDashboardData>('/residents/me/dashboard');
    return {
      ...dashboard,
      assignedRoom: normalizeAssignedRoom(dashboard.assignedRoom),
    };
  },
  getResidentProfile: () => apiRequest<ResidentItem>('/residents/me'),
  updateResidentProfile: (payload: {
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    permanentAddress?: string;
    idProofType?: string;
    idProofLast4?: string;
    occupation?: string;
  }) => apiRequest<ResidentItem>('/residents/me', { method: 'PUT', body: payload }),
  getResidentAssignedRoom: async () =>
    normalizeAssignedRoom(await apiRequest<ResidentAssignedRoom | null>('/residents/me/room')),
  acceptResidentInvitation: (inviteCode: string) =>
    apiRequest<ResidentInvitationItem>('/residents/me/invitations/accept', {
      method: 'POST',
      body: { inviteCode },
    }),
};

function normalizeAssignedRoom(
  room: ResidentAssignedRoom | null | undefined
): ResidentAssignedRoom | null {
  if (!room) {
    return null;
  }
  return {
    ...room,
    propertyAmenities: normalizePropertyAmenities(room.propertyAmenities),
  };
}
