import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingView } from '../../components/LoadingView';
import { NotificationsModal } from '../../components/NotificationsModal';
import { SectionHeader } from '../../components/SectionHeader';
import { StatCard } from '../../components/StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { usePortalData } from '../../context/PortalDataContext';
import { OwnerStackParamList } from '../../navigation/OwnerNavigator';
import { COLORS } from '../../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { PaymentDocumentItem } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';
import {
  downloadAndReportPaymentDocument,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

export const OwnerDashboardScreen: React.FC<{ navigation?: any }> = () => {
  const navigation = useNavigation<NativeStackNavigationProp<OwnerStackParamList>>();
  const { user } = useAuth();
  const {
    dashboardStats,
    ownerProfile,
    announcements,
    notifications,
    unreadNotificationsCount,
    notificationPreferences,
    paymentDocuments,
    markNotificationRead,
    markAllNotificationsRead,
    reconcileGatewayOrders,
    retryPendingDocuments,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
  } = usePortalData();

  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [busyDocKey, setBusyDocKey] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading && !dashboardStats) {
    return <LoadingView fullscreen message="Loading GrihaSutra owner dashboard..." />;
  }

  const stats = dashboardStats;
  const recentAnnouncements = announcements.slice(0, 3);
  const pendingVerifyCount = stats?.pendingVerificationCount ?? 0;
  const upcomingDues = stats?.upcomingDueDates ?? [];
  const recentPayments = stats?.recentPayments ?? [];
  const recentDocs =
    stats?.recentDocuments && stats.recentDocuments.length > 0
      ? stats.recentDocuments
      : paymentDocuments.slice(0, 10);
  const gatewayExceptions = stats?.gatewayExceptions ?? [];
  const exceptionsCount = stats?.exceptionsCount ?? gatewayExceptions.length;
  const billingStatus = stats?.automatedBillingStatus ?? null;

  const successCount = stats?.successfulPaymentsCount ?? 0;
  const failedCount = stats?.failedPaymentsCount ?? 0;
  const stuckCount = stats?.prolongedPendingPaymentsCount ?? 0;
  const invoiceDocsCount = stats?.generatedInvoiceDocumentsCount ?? 0;
  const receiptDocsCount = stats?.generatedReceiptDocumentsCount ?? 0;

  const handleDocumentPdfAction = async (doc: PaymentDocumentItem, action: PdfAction) => {
    const key = `${doc.id}-${action}`;
    setBusyDocKey(key);
    setActionError(null);
    try {
      const result = await downloadAndReportPaymentDocument(doc, {
        inline: action === 'VIEW',
        action,
      });
      setActionFeedback(
        formatPdfActionFeedback(
          doc.documentType === 'INVOICE_PDF' ? 'invoice' : 'receipt',
          result
        )
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to process payment PDF document.');
    } finally {
      setBusyDocKey(null);
    }
  };

  const handleRetryPendingDocuments = async () => {
    setActionError(null);
    try {
      const recovered = await retryPendingDocuments();
      setActionFeedback(
        recovered > 0
          ? `Recovered ${recovered} pending invoice/receipt PDF set(s).`
          : 'All verified payments already have generated PDF documents.'
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to retry pending PDF generation.'
      );
    }
  };

  const handleQuickReconcile = async () => {
    setActionError(null);
    try {
      const orders = await reconcileGatewayOrders();
      setActionFeedback(`Gateway reconciliation synced (${orders.length} order(s) checked).`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to reconcile gateway orders.');
    }
  };

  return (
    <AppScreen refreshing={refreshing} onRefresh={refreshAll}>
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTitleCol}>
            <Text style={styles.greeting}>GRIHASUTRA • OWNER PORTAL</Text>
            <Text style={styles.businessName}>
              {ownerProfile?.businessName || `${user?.fullName || 'PG Owner'}'s PG`}
            </Text>
            <Text style={styles.subline}>
              Live database sync | {stats?.totalProperties ?? 0} properties |{' '}
              {stats?.occupancyPercentage ?? 0}% occupancy
            </Text>
          </View>
          <Pressable
            onPress={() => setNotificationsOpen(true)}
            style={styles.bellButton}
            testID="owner-notifications-button"
          >
            <Ionicons name="notifications-outline" size={20} color={COLORS.midnightNavy} />
            <Text style={styles.bellText}>
              {unreadNotificationsCount > 0 ? String(unreadNotificationsCount) : '0'}
            </Text>
          </Pressable>
        </View>

        <View style={styles.rentStrip}>
          <View style={styles.rentStripCol}>
            <Text style={styles.rentStripLabel}>EXPECTED RENT</Text>
            <Text style={styles.rentStripVal} testID="owner-expected-rent">
              {formatINR(stats?.expectedMonthlyRent ?? 0)}
            </Text>
          </View>
          <View style={styles.rentStripCol}>
            <Text style={styles.rentStripLabel}>PAID / UNPAID</Text>
            <Text style={styles.rentStripVal} testID="owner-paid-unpaid-residents">
              {stats?.paidResidentsCount ?? 0} / {stats?.pendingResidentsCount ?? 0} residents
            </Text>
          </View>
          <View style={styles.rentStripCol}>
            <Text style={styles.rentStripLabel}>VERIFY QUEUE</Text>
            <Text style={styles.rentStripVal}>{pendingVerifyCount} awaiting</Text>
          </View>
        </View>
      </View>

      {error || actionError ? (
        <ErrorBanner
          message={actionError || error || ''}
          onRetry={refreshAll}
          onDismiss={() => {
            setActionError(null);
            clearError();
          }}
        />
      ) : null}

      {actionFeedback ? (
        <AppCard highlighted testID="owner-dashboard-feedback">
          <Text style={TYPOGRAPHY.bodyMedium}>{actionFeedback}</Text>
        </AppCard>
      ) : null}

      {pendingVerifyCount > 0 ? (
        <AppCard highlighted style={styles.verifyAlertCard}>
          <View style={styles.itemHeader}>
            <View style={{ flex: 1 }}>
              <Text style={TYPOGRAPHY.h3}>
                {pendingVerifyCount} Payment{pendingVerifyCount === 1 ? '' : 's'} Pending Verification
              </Text>
              <Text style={TYPOGRAPHY.caption}>
                Check your bank statement and confirm or reject UTR references.
              </Text>
            </View>
            <StatusBadge label="ACTION" tone="accent" />
          </View>
          <AppButton
            label="Verify Payments Now"
            onPress={() => navigation.navigate('OwnerPayments')}
            testID="verify-payments-shortcut-button"
          />
        </AppCard>
      ) : null}

      <View style={styles.grid}>
        <StatCard
          label="Occupied Beds"
          value={`${stats?.occupiedBeds ?? 0}/${stats?.totalBeds ?? 0}`}
          caption={`${stats?.vacantBeds ?? 0} vacant | ${stats?.maintenanceBeds ?? 0} maint.`}
          iconName="bed"
          onPress={() => navigation.navigate('RoomsBeds', {})}
        />
        <StatCard
          label="Active Residents"
          value={String(stats?.totalResidents ?? 0)}
          caption={`${stats?.activeBookings ?? 0} active stays`}
          iconName="people"
          onPress={() => navigation.navigate('Residents' as never)}
        />
        <StatCard
          label="Collected (Month)"
          value={formatINR(stats?.collectedThisMonth ?? 0)}
          caption={`${successCount} verified | ${stats?.pendingKycCount ?? 0} KYC`}
          iconName="wallet"
          onPress={() => navigation.navigate('OwnerPayments')}
        />
        <StatCard
          label="Outstanding Rent"
          value={formatINR(stats?.pendingRentTotal ?? 0)}
          caption={`Overdue: ${formatINR(stats?.overdueRentTotal ?? 0)} (${stats?.overdueInvoicesCount ?? 0})`}
          iconName="alert-circle"
          accent={(stats?.overdueInvoicesCount ?? 0) > 0}
          onPress={() => navigation.navigate('RentManagement' as never)}
        />
        <StatCard
          label="Gateway Telemetry"
          value={`${successCount} OK`}
          caption={`${failedCount} failed | ${stuckCount} stuck`}
          iconName="pulse-outline"
          accent={failedCount > 0 || stuckCount > 0}
          onPress={() => navigation.navigate('OwnerPayments')}
        />
        <StatCard
          label="PDF Docs & Alerts"
          value={`${invoiceDocsCount}/${receiptDocsCount}`}
          caption={`INV/REC | ${unreadNotificationsCount} unread`}
          iconName="document-text-outline"
          onPress={() => setNotificationsOpen(true)}
        />
      </View>

      <SectionHeader title="Automated Billing Status" />
      <AppCard style={styles.card} highlighted={billingStatus?.status === 'FAILED'} testID="automated-billing-status-card">
        {billingStatus ? (
          <>
            <View style={styles.itemHeader}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>Scheduler & Startup Catch-Up</Text>
                <Text style={TYPOGRAPHY.caption}>
                  Trigger: {billingStatus.triggerSource} | Last Run:{' '}
                  {billingStatus.lastRunAt
                    ? new Date(billingStatus.lastRunAt).toLocaleString('en-IN')
                    : '-'}
                </Text>
              </View>
              <StatusBadge
                label={billingStatus.status}
                tone={billingStatus.status === 'FAILED' ? 'accent' : 'navy'}
              />
            </View>
            <View style={styles.telemetryRow}>
              <Text style={TYPOGRAPHY.bodyMedium}>
                Invoices Created: {billingStatus.invoicesGeneratedCount}
              </Text>
              <Text style={TYPOGRAPHY.bodyMedium}>
                Late Fees Applied: {billingStatus.lateFeesAppliedCount}
              </Text>
            </View>
            {billingStatus.failureMessage ? (
              <Text style={styles.errorText} testID="automated-billing-failure-msg">
                Failure: {billingStatus.failureMessage}
              </Text>
            ) : null}
          </>
        ) : (
          <View style={styles.itemHeader}>
            <View style={{ flex: 1 }}>
              <Text style={TYPOGRAPHY.h3}>Automated Billing Enabled</Text>
              <Text style={TYPOGRAPHY.caption}>
                No scheduled billing cycle execution has been recorded yet.
              </Text>
            </View>
            <StatusBadge label="IDLE" tone="navy" />
          </View>
        )}
      </AppCard>

      <SectionHeader
        title={`Gateway & Collection Exceptions (${exceptionsCount})`}
        actionLabel={exceptionsCount > 0 ? 'Sync Orders' : undefined}
        onActionPress={exceptionsCount > 0 ? () => void handleQuickReconcile() : undefined}
      />
      {gatewayExceptions.length === 0 ? (
        <EmptyState
          iconName="shield-checkmark-outline"
          title="No Exceptions Requiring Attention"
          message="All Easebuzz gateway orders and owner onboarding checks are clear."
        />
      ) : (
        gatewayExceptions.map((ex, idx) => (
          <AppCard
            key={`${ex.exceptionType}-${ex.orderId ?? idx}`}
            highlighted
            style={styles.card}
            testID={`owner-exception-${idx}`}
          >
            <View style={styles.itemHeader}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>{ex.title}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {formatDateShort(ex.detectedAt)} • {ex.exceptionType.replace(/_/g, ' ')}
                </Text>
              </View>
              <StatusBadge label={ex.severity} tone="accent" />
            </View>
            <Text style={TYPOGRAPHY.body}>{ex.description}</Text>
            <AppButton
              label={
                ex.exceptionType === 'ONBOARDING_INCOMPLETE'
                  ? 'Complete Gateway Setup'
                  : 'Inspect in Payments'
              }
              variant="secondary"
              onPress={() =>
                ex.exceptionType === 'ONBOARDING_INCOMPLETE'
                  ? navigation.navigate('OwnerProfile' as never)
                  : navigation.navigate('OwnerPayments')
              }
            />
          </AppCard>
        ))
      )}

      <SectionHeader
        title="Notification & Alert Status"
        actionLabel="Alert Settings"
        onActionPress={() => navigation.navigate('OwnerProfile' as never)}
      />
      <AppCard style={styles.card} testID="owner-notification-status-card">
        <View style={styles.itemHeader}>
          <View style={{ flex: 1 }}>
            <Text style={TYPOGRAPHY.h3}>
              {unreadNotificationsCount > 0
                ? `${unreadNotificationsCount} Unread Owner Alert${unreadNotificationsCount === 1 ? '' : 's'}`
                : 'All Owner Alerts Read'}
            </Text>
            <Text style={TYPOGRAPHY.caption}>
              Exception Alerts:{' '}
              {notificationPreferences
                ? notificationPreferences.ownerExceptionAlertsEnabled
                  ? 'Enabled'
                  : 'Paused'
                : 'Default Enabled'}{' '}
              | Payment Alerts:{' '}
              {notificationPreferences
                ? notificationPreferences.paymentAlertsEnabled
                  ? 'Enabled'
                  : 'Paused'
                : 'Default Enabled'}
            </Text>
          </View>
          <StatusBadge
            label={unreadNotificationsCount > 0 ? 'UNREAD' : 'CAUGHT UP'}
            tone={unreadNotificationsCount > 0 ? 'accent' : 'navy'}
          />
        </View>
        <AppButton
          label={`Open Notification Feed (${notifications.length})`}
          variant="secondary"
          onPress={() => setNotificationsOpen(true)}
          testID="open-owner-notification-feed-button"
        />
      </AppCard>

      <SectionHeader
        title="Upcoming Rent Due Dates"
        actionLabel="All Dues"
        onActionPress={() => navigation.navigate('RentManagement' as never)}
      />
      {upcomingDues.length === 0 ? (
        <EmptyState
          iconName="calendar-outline"
          title="No Upcoming Rent Dues"
          message="Generated upcoming and due-today resident invoices appear here automatically."
        />
      ) : (
        upcomingDues.map((due) => (
          <AppCard key={due.invoiceId} style={styles.card} testID={`owner-upcoming-due-${due.invoiceId}`}>
            <View style={styles.itemHeader}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>
                  {due.residentName} • {formatINR(due.amountDue)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {due.propertyName} • Room {due.roomNumber} | {due.invoiceNumber}
                </Text>
              </View>
              <StatusBadge
                label={due.status}
                tone={due.status === 'DUE' ? 'accent' : 'navy'}
              />
            </View>
            <Text style={TYPOGRAPHY.caption}>Due Date: {formatDateShort(due.dueDate)}</Text>
          </AppCard>
        ))
      )}

      <SectionHeader
        title="Recent Payment Activity"
        actionLabel="Full Ledger"
        onActionPress={() => navigation.navigate('OwnerPayments')}
      />
      {recentPayments.length === 0 ? (
        <EmptyState
          iconName="cash-outline"
          title="No Recent Payments Yet"
          message="Verified gateway and manual rent collections appear here in real time."
        />
      ) : (
        recentPayments.map((pay) => (
          <AppCard key={pay.paymentId} style={styles.card} testID={`owner-recent-payment-${pay.paymentId}`}>
            <View style={styles.itemHeader}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>
                  {pay.residentName} • {formatINR(pay.amount)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {pay.propertyName} • Room {pay.roomNumber} | {pay.invoiceNumber}
                </Text>
              </View>
              <StatusBadge
                label={pay.status}
                tone={pay.status === 'COMPLETED' ? 'navy' : 'accent'}
              />
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Method: {pay.paymentMethod.replace(/_/g, ' ')}
              {pay.referenceNumber ? ` | Ref: ${pay.referenceNumber}` : ''}
              {pay.settlementStatus ? ` | Settlement: ${pay.settlementStatus}` : ''}
            </Text>
            <Text style={styles.dateNote}>{formatDateShort(pay.timestamp)}</Text>
          </AppCard>
        ))
      )}

      <SectionHeader
        title="Generated Invoices & Receipts"
        actionLabel="Retry Pending"
        onActionPress={() => void handleRetryPendingDocuments()}
      />
      {recentDocs.length === 0 ? (
        <EmptyState
          iconName="document-outline"
          title="No Generated PDF Documents Yet"
          message="Verified paid rent invoices and receipts generated by GrihaSutra appear here."
        />
      ) : (
        recentDocs.map((doc) => (
          <AppCard key={doc.id} style={styles.card} testID={`owner-doc-card-${doc.id}`}>
            <View style={styles.itemHeader}>
              <View style={{ flex: 1 }}>
                <Text style={TYPOGRAPHY.h3}>{doc.documentNumber}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {doc.documentType === 'INVOICE_PDF' ? 'Paid Invoice PDF' : 'Payment Receipt PDF'} •{' '}
                  {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                </Text>
              </View>
              <StatusBadge
                label={doc.documentType === 'INVOICE_PDF' ? 'INVOICE' : 'RECEIPT'}
                tone="navy"
              />
            </View>
            <Text style={TYPOGRAPHY.caption}>
              {doc.filename} • {formatDateShort(doc.generatedAt)}
            </Text>
            <View style={styles.quickRow}>
              <AppButton
                label="View"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'VIEW')}
                loading={busyDocKey === `${doc.id}-VIEW`}
                testID={`owner-doc-view-${doc.id}`}
                style={styles.quickBtn}
              />
              <AppButton
                label="Download"
                onPress={() => void handleDocumentPdfAction(doc, 'DOWNLOAD')}
                loading={busyDocKey === `${doc.id}-DOWNLOAD`}
                testID={`owner-doc-download-${doc.id}`}
                style={styles.quickBtn}
              />
            </View>
            <View style={styles.quickRow}>
              <AppButton
                label="Share"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'SHARE')}
                loading={busyDocKey === `${doc.id}-SHARE`}
                testID={`owner-doc-share-${doc.id}`}
                style={styles.quickBtn}
              />
              <AppButton
                label="Print"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'PRINT')}
                loading={busyDocKey === `${doc.id}-PRINT`}
                testID={`owner-doc-print-${doc.id}`}
                style={styles.quickBtn}
              />
            </View>
          </AppCard>
        ))
      )}

      <SectionHeader title="Quick Owner Actions" />
      <View style={styles.quickRow}>
        <AppButton
          label="Add Property"
          onPress={() => navigation.navigate('Properties' as never)}
          style={styles.quickBtn}
        />
        <AppButton
          label="Rooms & Beds"
          variant="secondary"
          onPress={() => navigation.navigate('RoomsBeds', {})}
          style={styles.quickBtn}
        />
      </View>
      <View style={styles.quickRow}>
        <AppButton
          label="Verify & Ledger"
          variant="secondary"
          onPress={() => navigation.navigate('OwnerPayments')}
          style={styles.quickBtn}
        />
        <AppButton
          label="Complaints"
          variant="secondary"
          onPress={() => navigation.navigate('OwnerComplaints')}
          style={styles.quickBtn}
        />
      </View>
      <AppButton
        label={`Open Financial & Occupancy Reports (${stats?.openComplaintsCount ?? 0} open issues)`}
        variant="secondary"
        onPress={() => navigation.navigate('Reports')}
        loading={mutating}
      />

      <SectionHeader title="Recent PG Announcements" />
      {recentAnnouncements.length === 0 ? (
        <EmptyState
          iconName="megaphone-outline"
          title="No Active Announcements"
          message="Publish notices from Reports & Notices to inform all residents."
        />
      ) : (
        recentAnnouncements.map((ann) => (
          <AppCard key={ann.id} highlighted={ann.priority === 'URGENT'}>
            <View style={styles.itemHeader}>
              <Text style={TYPOGRAPHY.h3}>{ann.title}</Text>
              <StatusBadge
                label={ann.priority}
                tone={ann.priority === 'URGENT' ? 'accent' : 'navy'}
              />
            </View>
            <Text style={TYPOGRAPHY.body}>{ann.content}</Text>
            <Text style={styles.dateNote}>{formatDateShort(ann.createdAt)}</Text>
          </AppCard>
        ))
      )}

      <NotificationsModal
        visible={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onMarkRead={async (id) => {
          await markNotificationRead(id);
        }}
        onMarkAllRead={async () => {
          await markAllNotificationsRead();
        }}
        onOpenNotificationTarget={(notif) => {
          if (
            notif.transactionSubmissionId ||
            notif.targetType === 'PAYMENT_SUBMISSION' ||
            notif.targetType === 'GATEWAY_PAYMENT_RECEIVED' ||
            notif.targetType === 'GATEWAY_PAYMENT_REFUNDED' ||
            notif.targetType?.startsWith('OWNER_EXCEPTION_')
          ) {
            navigation.navigate('OwnerPayments');
          }
        }}
      />
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: COLORS.midnightNavy,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  heroTitleCol: {
    flex: 1,
    gap: 4,
  },
  bellButton: {
    backgroundColor: COLORS.tangerine,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  bellText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.midnightNavy,
  },
  greeting: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.tangerine,
    letterSpacing: 0.5,
  },
  businessName: {
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.iceBlue,
  },
  subline: {
    fontSize: 12,
    color: COLORS.iceBlueShade,
  },
  rentStrip: {
    flexDirection: 'row',
    backgroundColor: COLORS.midnightNavyHover,
    borderRadius: RADII.md,
    padding: SPACING.sm,
    gap: SPACING.sm,
  },
  rentStripCol: {
    flex: 1,
    gap: 2,
  },
  rentStripLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: COLORS.tangerine,
    letterSpacing: 0.4,
  },
  rentStripVal: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.iceBlue,
  },
  verifyAlertCard: {
    gap: SPACING.sm,
  },
  card: {
    gap: SPACING.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  telemetryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginTop: 2,
  },
  errorText: {
    ...TYPOGRAPHY.caption,
    color: COLORS.tangerineHover,
    fontWeight: '600',
  },
  quickRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  quickBtn: {
    flex: 1,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
    gap: SPACING.sm,
  },
  dateNote: {
    marginTop: SPACING.xs,
    fontSize: 11,
    color: COLORS.midnightNavyMuted,
  },
});
