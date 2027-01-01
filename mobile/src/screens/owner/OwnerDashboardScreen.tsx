import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNavigation } from '@react-navigation/native';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingView } from '../../components/LoadingView';
import { SectionHeader } from '../../components/SectionHeader';
import { currency } from './money';
import { StatCard, needsFullStatWidth } from './StatCard';
import { StatusBadge } from '../../components/StatusBadge';
import { useAuth } from '../../context/AuthContext';
import { usePortalData } from '../../context/PortalDataContext';
import { OwnerTabParamList } from '../../navigation/OwnerNavigator';
import { COLORS, PALETTE } from '../../theme/colors';
import { SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { PaymentDocumentItem } from '../../types/domain';
import { formatDateShort, formatINR, todayIsoDate } from '../../utils/displayFormatters';
import {
  downloadAndReportPaymentDocument,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

export const OwnerDashboardScreen: React.FC<{ navigation?: any }> = () => {
  const navigation = useNavigation<BottomTabNavigationProp<OwnerTabParamList>>();
  const { user } = useAuth();
  const {
    dashboardStats, bookings, bookingsMeta,
    selectedProperty,
    ownerProfile,
    announcements,
    notifications,
    unreadNotificationsCount,
    notificationPreferences,
    paymentDocuments,
    retryPendingDocuments,
    loading,
    refreshing,
    mutating,
    error,
    clearError,
    refreshAll,
  } = usePortalData();

  const { width, fontScale } = useWindowDimensions();
  const compact = width / fontScale < 310;
  const [busyDocKey, setBusyDocKey] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (loading && !dashboardStats) {
    return <LoadingView fullscreen skeleton message="Loading GrihaSutra owner dashboard..." />;
  }

  if (!dashboardStats) {
    return (
      <AppScreen refreshing={refreshing} onRefresh={refreshAll}>
        {error ? <ErrorBanner message={error} onRetry={refreshAll} /> : (
          <EmptyState title="Add your first property" iconName="business-outline"
            message="Set up a PG to manage rooms, tenants and rent."
            actionLabel="Open Properties" onActionPress={() => navigation.navigate('Properties')} />
        )}
      </AppScreen>
    );
  }
  const stats = dashboardStats;
  const recentAnnouncements = announcements.slice(0, 3);
  const pendingVerifyCount = stats?.pendingVerificationCount ?? 0;
  const upcomingDues = stats?.upcomingDueDates ?? [];
  const recentPayments = [...(stats.recentPayments ?? [])].sort((a,b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  const recentDocs =
    stats?.recentDocuments && stats.recentDocuments.length > 0
      ? stats.recentDocuments
      : paymentDocuments.slice(0, 10);
  const gatewayExceptions = stats?.gatewayExceptions ?? [];
  const exceptionsCount = stats?.exceptionsCount ?? gatewayExceptions.length;
  const billingStatus = stats?.automatedBillingStatus ?? null;

  const successCount = stats?.successfulPaymentsCount ?? 0;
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

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  const occupancy = Math.max(0, Math.min(stats.occupancyPercentage || 0, 100));
  const notices = (bookings ?? []).filter(b => b.status === 'NOTICE_GIVEN' && b.propertyId === selectedProperty?.id);
  const complete = !!selectedProperty && !bookingsMeta?.hasNext && notices.length === stats.noticeGivenCount;
  const today = todayIsoDate();
  const next = new Date(today.slice(0, 7) + '-01T00:00:00Z');
  next.setUTCMonth(next.getUTCMonth() + 1);
  const approved = notices.filter(b => b.noticeApproved && b.expectedCheckOutDate);
  const departures = (month: string) => approved.filter(b => b.expectedCheckOutDate!.startsWith(month) && b.expectedCheckOutDate! >= today).length;
  const forecast = [
    ['Leaving This Month', departures(today.slice(0,7))],
    ['Expected Next Month', departures(next.toISOString().slice(0,7))],
    ['Pending Reviews', notices.filter(b => !b.noticeApproved).length],
    ['Overdue Checkouts', approved.filter(b => b.expectedCheckOutDate! < today).length],
  ] as const;
  const collected = formatINR(stats.collectedThisMonth ?? 0);
  const outstanding = formatINR(stats.pendingRentTotal ?? 0);
  const stackRent = compact || [collected, outstanding].some(value => needsFullStatWidth(value, width, fontScale));
  const shortcuts = [
    { label: 'Add Tenant', icon: 'person-add-outline', open: () => navigation.navigate('Residents', {action:'invite'}) },
    { label: 'Add Room', icon: 'business-outline', open: () => navigation.navigate('RoomsBeds', {action:'add'}) },
    { label: 'Assign Bed', icon: 'bed-outline', open: () => navigation.navigate('RoomsBeds', {action:'vacant'}) },
  ] as const;
  const alerts = [
    { label: 'Overdue Rent Payments', count: stats.overdueInvoicesCount, route: 'RentManagement', icon: 'alert-circle-outline' },
    { label: 'Pending KYC Verification', count: stats.pendingKycCount, route: 'Residents', icon: 'shield-checkmark-outline' },
    { label: 'Open Complaints', count: stats.openComplaintsCount, route: 'OwnerComplaints', icon: 'build-outline' },
    { label: 'Pending Maintenance', count: stats.maintenanceBeds, route: 'RoomsBeds', icon: 'hammer-outline' },

  ] as const;

  return (
    <AppScreen refreshing={refreshing} onRefresh={refreshAll}>
      <View style={styles.heroCard}>
        <View style={styles.itemHeader}>
          <View style={styles.headerCopy}>
            <Text style={styles.greeting}>Good {greeting}{user?.fullName ? ', ' + user.fullName.trim().split(/\s+/)[0] : ''}</Text>
            <Text style={styles.businessName}>{selectedProperty?.name || ownerProfile?.businessName || 'GrihaSutra Kendra'}</Text>
          </View>
          <Text style={styles.occupancy}>{occupancy}% Occupied</Text>
        </View>
        <View style={styles.track}>
          <View style={[styles.trackFill, { width: String(occupancy)+'%' as `${number}%` }]} />
        </View>
        <View style={styles.itemHeader}>
          <Text style={styles.greeting}>{stats.totalRooms} {stats.totalRooms === 1 ? 'Room' : 'Rooms'}</Text>
          <Text style={styles.greeting}>Beds: {stats.occupiedBeds} occupied · {stats.vacantBeds} vacant</Text>
        </View>
      </View>
      {!selectedProperty && stats.totalProperties === 0 ? (
        <EmptyState title="Add your first property" iconName="business-outline"
          message="Set up a PG to manage rooms, tenants and rent."
          actionLabel="Open Properties" onActionPress={() => navigation.navigate('Properties')} />
      ) : null}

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

      <View testID="dashboard-counts" style={compact ? styles.stack : styles.pair}>
        <StatCard
          layout={compact ? 'stacked' : 'paired'}
          label="Occupied Beds"
          value={`${stats?.occupiedBeds ?? 0}/${stats?.totalBeds ?? 0}`}
          caption={`${stats?.vacantBeds ?? 0} vacant | ${stats?.maintenanceBeds ?? 0} maint.`}
          iconName="bed"
          onPress={() => navigation.navigate('RoomsBeds', {})}
        />
        <StatCard
          layout={compact ? 'stacked' : 'paired'}
          label="Active Tenants"
          value={String(stats?.activeBookings ?? 0)}
          caption={`${stats?.activeBookings ?? 0} active stays`}
          iconName="people"
          onPress={() => navigation.navigate('Residents')}
        />
      </View>
      <View testID="dashboard-rent" style={stackRent ? styles.stack : styles.pair}>
        <StatCard
          layout={stackRent ? 'stacked' : 'paired'}
          label="Rent Collected"
          value={collected}
          caption={`${successCount} verified · ${new Date().toLocaleDateString('en-IN', {month:'short', year:'numeric'})}`}
          iconName="wallet"
          onPress={() => navigation.navigate('OwnerPayments')}
        />
        <StatCard
          layout={stackRent ? 'stacked' : 'paired'}
          label="Outstanding Rent"
          value={outstanding}
          caption={`Overdue: ${formatINR(stats?.overdueRentTotal ?? 0)} (${stats?.overdueInvoicesCount ?? 0})`}
          iconName="alert-circle"
          accent={(stats?.overdueInvoicesCount ?? 0) > 0}
          onPress={() => navigation.navigate('RentManagement')}
        />
      </View>

      {stats.heldDepositsPaise != null && (
        <AppCard style={styles.deposit} onPress={() => navigation.navigate('LeavingResidents',{page:'ACTIVE'})}>
          <View style={styles.itemHeader}>
            <Text style={TYPOGRAPHY.h3}>Security Deposits Held</Text>
            <Text style={styles.amount}>{currency(stats.heldDepositsPaise)}</Text>
          </View>
          <View style={styles.itemHeader}>
            <Text style={[TYPOGRAPHY.caption, styles.headerCopy]}>{stats.activeBookings} active stays · Excluded from rental income</Text>
            <Text style={{fontFamily:'InterSemiBold',color:'#635BFF'}}>View Ledger</Text>
          </View>
        </AppCard>
      )}
      <SectionHeader title="Attention Required" />
      {alerts.some(a => a.count > 0) ? <AppCard style={{ paddingVertical: 4 }}>
        {alerts.filter(a => a.count > 0).map((a, idx, list) => (
          <Pressable key={a.route} accessibilityRole="button"
            style={[styles.attention, idx === list.length - 1 && styles.attentionLast]}
            onPress={() => navigation.navigate(a.route)}>
            <Ionicons name={a.icon} size={20} color={a.route === 'RentManagement' ? PALETTE.error : PALETTE.brand} />
            <Text style={[TYPOGRAPHY.bodyMedium,{flex:1,minWidth:0}]}>{a.label}</Text>
            <View style={[styles.countPill, a.route === 'RentManagement' && styles.countPillError]}>
              <Text style={[styles.countPillText, a.route === 'RentManagement' && styles.countPillTextError]}>{a.count}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={PALETTE.secondaryText} />
          </Pressable>
        ))}
      </AppCard> : !pendingVerifyCount ? <Text style={TYPOGRAPHY.body}>You're all caught up</Text> : null}
      {pendingVerifyCount > 0 ? (
        <AppCard highlighted style={styles.verifyAlertCard}>
          <View style={styles.itemHeader}>
            <View style={styles.headerCopy}>
              <Text style={TYPOGRAPHY.h3}>
                {pendingVerifyCount} Payment{pendingVerifyCount === 1 ? '' : 's'} Pending Verification
              </Text>
              <Text style={TYPOGRAPHY.caption}>
                Check your bank statement and confirm or reject UTR references.
              </Text>
            </View>
            <StatusBadge label="ACTION" tone="warning" />
          </View>
          <AppButton
            label="Verify Payments Now"
            onPress={() => navigation.navigate('OwnerPayments')}
            testID="verify-payments-shortcut-button"
          />
        </AppCard>
      ) : null}

      {selectedProperty && ownerProfile?.businessName && ownerProfile.businessName !== selectedProperty.name
        ? <Text style={TYPOGRAPHY.caption}>{ownerProfile.businessName}</Text> : null}
      <SectionHeader wrap title="Upcoming Vacancies" actionLabel="View All"
        onActionPress={() => navigation.navigate('LeavingResidents', {page:'NOTICE_GIVEN'})} />
      <AppCard style={styles.stack}>
        {[0, 2].map(start => (
          <View key={start} style={compact ? styles.stack : styles.pair}>
            {forecast.slice(start, start + 2).map(([label, count], offset) => (
              <View key={label} style={[styles.forecast, !compact && styles.column,
                {backgroundColor: [COLORS.canvas, '#F5F4FF', '#FEF3C7', '#FEE2E2'][start + offset]}]}>
                <Text style={TYPOGRAPHY.caption}>{label}</Text>
                <Text style={[styles.amount, {color: ['#111827', '#463ED1', '#92400E', '#B91C1C'][start + offset]}]}>{complete ? count : '—'}</Text>
              </View>
            ))}
          </View>
        ))}
        {!complete && <Text style={TYPOGRAPHY.caption}>Open View All for the complete forecast.</Text>}
      </AppCard>
      <SectionHeader title="Quick Actions" />
      <View testID="dashboard-shortcuts" style={styles.pair}>
        {shortcuts.map(({ label, icon, open }) => (
          <Pressable key={label} accessibilityRole="button" onPress={open}
            style={({pressed}) => [styles.shortcut, styles.column, pressed && styles.selected]}>
            <View style={styles.icon}><Ionicons name={icon} size={20} color={COLORS.brand} /></View>
            <Text style={styles.shortcutLabel}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={compact ? styles.stack : styles.pair}>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('OwnerPayments', {action:'record'})}
          style={({pressed}) => [styles.shortcut, styles.inlineAction, !compact && styles.column, pressed && styles.selected]}>
          <View style={styles.icon}><Ionicons name="wallet-outline" size={20} color={COLORS.brand} /></View>
          <Text style={[styles.shortcutLabel, styles.inlineLabel]}>Record Payment</Text>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={() => navigation.navigate('OwnerComplaints')}
          style={({pressed}) => [styles.shortcut, styles.inlineAction, !compact && styles.column, pressed && styles.selected]}>
          <View style={styles.icon}><Ionicons name="construct-outline" size={20} color={COLORS.brand} /></View>
          <Text style={[styles.shortcutLabel, styles.inlineLabel]}>View Complaints</Text>
        </Pressable>
      </View>
      <SectionHeader
        wrap
        title="Recent Payment Activity"
        actionLabel="Full Ledger"
        onActionPress={() => navigation.navigate('OwnerPayments')}
      />
      {recentPayments.length === 0 ? (
        <EmptyState
          compact
          iconName="cash-outline"
          title="No Recent Payments Yet"
          message="Verified rent collections appear here in real time."
        />
      ) : (
        recentPayments.map((pay) => (
          <AppCard key={pay.paymentId} style={styles.card} testID={`owner-recent-payment-${pay.paymentId}`}>
            <View style={styles.itemHeader}>
              <View style={styles.headerCopy}>
                <Text style={TYPOGRAPHY.h3}>
                  {pay.residentName} • {formatINR(pay.amount)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {pay.propertyName} • Room {pay.roomNumber} | {pay.invoiceNumber}
                </Text>
              </View>
              <StatusBadge
                label={pay.status}
                tone={pay.status === 'COMPLETED' ? 'success' : 'warning'}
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

      <View style={compact ? styles.stack : styles.quickRow}>
        <AppButton label="Add Property" variant="secondary" onPress={() => navigation.navigate('Properties')} style={compact ? undefined : styles.column} />
        <AppButton label="Rooms & Beds" variant="secondary" onPress={() => navigation.navigate('RoomsBeds', {})} style={compact ? undefined : styles.column} />
      </View>
      <AppButton
        label={`Open Financial & Occupancy Reports (${stats?.openComplaintsCount ?? 0} open issues)`}
        variant="secondary"
        onPress={() => navigation.navigate('Reports')}
        loading={mutating}
      />
      <SectionHeader title="Monthly Rent Outlook" />
      <AppCard style={styles.card}>
        <View style={styles.itemHeader}>
          <Text style={TYPOGRAPHY.h3}>Expected Rent</Text>
          <Text style={TYPOGRAPHY.h3} testID="owner-expected-rent">{formatINR(stats.expectedMonthlyRent)}</Text>
        </View>
        <Text style={TYPOGRAPHY.body} testID="owner-paid-unpaid-residents">Paid / Unpaid · {stats.paidResidentsCount ?? 0} / {stats.pendingResidentsCount ?? 0} tenants</Text>
        <Text style={TYPOGRAPHY.caption}>{pendingVerifyCount} awaiting</Text>
        <Text style={TYPOGRAPHY.caption}>Invoice / Receipt PDFs · {invoiceDocsCount}/{receiptDocsCount}</Text>
      </AppCard>

      <SectionHeader title="Automated Billing Status" />
      <AppCard style={styles.card} highlighted={billingStatus?.status === 'FAILED'} testID="automated-billing-status-card">
        {billingStatus ? (
          <>
            <View style={styles.itemHeader}>
              <View style={styles.headerCopy}>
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
                tone={billingStatus.status === 'FAILED' ? 'error' : 'success'}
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
            <View style={styles.headerCopy}>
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
        wrap
        title={`Historical Collection Exceptions (${exceptionsCount})`}
      />
      {gatewayExceptions.length === 0 ? (
        <EmptyState
          compact
          iconName="shield-checkmark-outline"
          title="No Exceptions Requiring Attention"
          message="No unresolved historical collection alerts were reported."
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
              <View style={styles.headerCopy}>
                <Text style={TYPOGRAPHY.h3}>{ex.title}</Text>
                <Text style={TYPOGRAPHY.caption}>
                  {formatDateShort(ex.detectedAt)} • {ex.exceptionType.replace(/_/g, ' ')}
                </Text>
              </View>
              <StatusBadge label={ex.severity} tone="error" />
            </View>
            <Text style={TYPOGRAPHY.body}>{ex.description}</Text>
          </AppCard>
        ))
      )}

      <SectionHeader
        wrap
        title="Notification & Alert Status"
        actionLabel="Alert Settings"
        onActionPress={() => navigation.navigate('OwnerProfile',{action:'settings'})}
      />
      <AppCard style={styles.card} testID="owner-notification-status-card">
        <View style={styles.itemHeader}>
          <View style={styles.headerCopy}>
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
            tone={unreadNotificationsCount > 0 ? 'warning' : 'success'}
          />
        </View>
        <AppButton
          label={`Open Notification Feed (${notifications.length})`}
          variant="secondary"
          onPress={() => navigation.navigate('Notifications')}
          testID="open-owner-notification-feed-button"
        />
      </AppCard>

      <SectionHeader
        wrap
        title="Upcoming Rent Due Dates"
        actionLabel="All Dues"
        onActionPress={() => navigation.navigate('RentManagement')}
      />
      {upcomingDues.length === 0 ? (
        <EmptyState
          compact
          iconName="calendar-outline"
          title="No Upcoming Rent Dues"
          message="Generated upcoming and due-today tenant invoices appear here automatically."
        />
      ) : (
        upcomingDues.map((due) => (
          <AppCard key={due.invoiceId} style={styles.card} testID={`owner-upcoming-due-${due.invoiceId}`}>
            <View style={styles.itemHeader}>
              <View style={styles.headerCopy}>
                <Text style={TYPOGRAPHY.h3}>
                  {due.residentName} • {formatINR(due.amountDue)}
                </Text>
                <Text style={TYPOGRAPHY.caption}>
                  {due.propertyName} • Room {due.roomNumber} | {due.invoiceNumber}
                </Text>
              </View>
              <StatusBadge
                label={due.status}
                tone={due.status === 'OVERDUE' ? 'error' : due.status === 'DUE' ? 'warning' : 'brand'}
              />
            </View>
            <Text style={TYPOGRAPHY.caption}>Due Date: {formatDateShort(due.dueDate)}</Text>
          </AppCard>
        ))
      )}

      <SectionHeader
        wrap
        title="Generated Invoices & Receipts"
        actionLabel="Retry Pending"
        onActionPress={() => void handleRetryPendingDocuments()}
      />
      {recentDocs.length === 0 ? (
        <EmptyState
          compact
          iconName="document-outline"
          title="No Generated PDF Documents Yet"
          message="Verified paid rent invoices and receipts generated by GrihaSutra appear here."
        />
      ) : (
        recentDocs.map((doc) => (
          <AppCard key={doc.id} style={styles.card} testID={`owner-doc-card-${doc.id}`}>
            <View style={styles.itemHeader}>
              <View style={styles.headerCopy}>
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
            <View style={compact ? styles.stack : styles.quickRow}>
              <AppButton
                label="View"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'VIEW')}
                loading={busyDocKey === `${doc.id}-VIEW`}
                testID={`owner-doc-view-${doc.id}`}
                style={compact ? undefined : styles.column}
              />
              <AppButton
                label="Download"
                onPress={() => void handleDocumentPdfAction(doc, 'DOWNLOAD')}
                loading={busyDocKey === `${doc.id}-DOWNLOAD`}
                testID={`owner-doc-download-${doc.id}`}
                style={compact ? undefined : styles.column}
              />
            </View>
            <View style={compact ? styles.stack : styles.quickRow}>
              <AppButton
                label="Share"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'SHARE')}
                loading={busyDocKey === `${doc.id}-SHARE`}
                testID={`owner-doc-share-${doc.id}`}
                style={compact ? undefined : styles.column}
              />
              <AppButton
                label="Print"
                variant="secondary"
                onPress={() => void handleDocumentPdfAction(doc, 'PRINT')}
                loading={busyDocKey === `${doc.id}-PRINT`}
                testID={`owner-doc-print-${doc.id}`}
                style={compact ? undefined : styles.column}
              />
            </View>
          </AppCard>
        ))
      )}


      <SectionHeader title="Recent PG Announcements" />
      {recentAnnouncements.length === 0 ? (
        <EmptyState
          compact
          iconName="megaphone-outline"
          title="No Active Announcements"
          message="Publish notices from Reports & Notices to inform all residents."
        />
      ) : (
        recentAnnouncements.map((ann) => (
          <AppCard key={ann.id} highlighted={ann.priority === 'URGENT'}>
            <View style={styles.itemHeader}>
              <Text style={[TYPOGRAPHY.h3, styles.headerCopy]}>{ann.title}</Text>
              <StatusBadge
                label={ann.priority}
                tone={ann.priority === 'URGENT' ? 'error' : ann.priority === 'IMPORTANT' ? 'warning' : 'neutral'}
              />
            </View>
            <Text style={TYPOGRAPHY.body}>{ann.content}</Text>
            <Text style={styles.dateNote}>{formatDateShort(ann.createdAt)}</Text>
          </AppCard>
        ))
      )}

    </AppScreen>
  );
};

const styles = StyleSheet.create({
  // Each row measures its tallest child before the next section is placed.
  stack: { gap: SPACING.md },
  pair: { flexDirection: 'row', alignItems: 'stretch', gap: SPACING.md },
  column: { flex: 1, minWidth: 0 },
  headerCopy: { flexGrow: 1, flexBasis: '55%', minWidth: 0, gap: SPACING.xs },
  forecast: { gap:4, padding:12, borderRadius:12, backgroundColor:COLORS.canvas },
  shortcut: { alignItems:'center', justifyContent:'center', gap:8, paddingVertical:12, paddingHorizontal:SPACING.xs, borderRadius:16, backgroundColor:COLORS.iceBlue, borderWidth:1, borderColor:COLORS.navyBorder },
  shortcutLabel: { ...TYPOGRAPHY.label, maxWidth:'100%', textAlign:'center' },
  inlineAction: { flexDirection:'row', alignItems:'center', gap:SPACING.sm, minHeight:44, maxWidth:'100%' },
  inlineLabel: { flexShrink:1 },
  icon: { padding:10, borderRadius:12, backgroundColor:'#F5F4FF' },
  selected: { backgroundColor:COLORS.tangerineTint },
  amount: { ...TYPOGRAPHY.h2, fontVariant:['tabular-nums'], color: '#463ED1' },
  deposit: { backgroundColor:'#F5F4FF', borderColor:COLORS.tangerineTint },
  heroCard: { backgroundColor:'#635BFF', padding:16, borderRadius:20, gap:12 },
  greeting: { fontFamily:'Inter', fontSize:13, lineHeight:18, color:'#FFFFFF' },
  businessName: { fontFamily:'InterSemiBold', fontSize:18, lineHeight:24, color:'#FFFFFF' },
  occupancy: { maxWidth:'100%', textAlign:'center', fontFamily:'InterMedium', fontSize:12, lineHeight:16, color:'#FFFFFF', backgroundColor:'#463ED1', borderRadius:20, paddingHorizontal:8, paddingVertical:4, overflow:'hidden' },
  track: { height:8, backgroundColor:'rgba(255,255,255,0.2)', overflow:'hidden', borderRadius:4 },
  trackFill: { height: 8, backgroundColor: PALETTE.success, borderRadius: 4 },
  attention: { flexDirection:'row', alignItems:'center', gap:12, paddingVertical:14, borderBottomWidth:StyleSheet.hairlineWidth, borderColor: PALETTE.secondary },
  attentionLast: { borderBottomWidth: 0 },
  countPill: { flexShrink: 0, backgroundColor: PALETTE.brandTint, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, minWidth: 26, alignItems: 'center' },
  countPillError: { backgroundColor: PALETTE.errorTint },
  countPillText: { fontFamily: 'InterSemiBold', fontSize: 12, color: PALETTE.brandDark, fontVariant: ['tabular-nums'] },
  countPillTextError: { color: PALETTE.errorText },
  verifyAlertCard: {
    gap: SPACING.sm,
  },
  card: {
    gap: SPACING.xs,
  },
  telemetryRow: {
    flexWrap: 'wrap',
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
  itemHeader: {
    flexWrap: 'wrap',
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
