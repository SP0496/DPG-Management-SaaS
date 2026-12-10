import React, { useCallback, useEffect, useState } from 'react';
import { Modal, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { pgApi } from '../../api/pgApi';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingView } from '../../components/LoadingView';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { ResidentStackParamList } from '../../navigation/ResidentNavigator';
import { COLORS } from '../../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { GatewayPaymentOrder, PaymentReceiptData } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';
import {
  downloadAndReportInvoicePdf,
  downloadAndReportReceiptPdf,
  formatPdfActionFeedback,
  PdfAction,
} from '../../utils/pdfDownloader';

const MAX_POLL_ATTEMPTS = 20;

export const PaymentStatusScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<ResidentStackParamList>>();
  const route = useRoute<RouteProp<ResidentStackParamList, 'PaymentStatus'>>();
  const { orderId, initialOrder } = route.params;

  const { syncGatewayOrder, refreshAll } = usePortalData();

  const [order, setOrder] = useState<GatewayPaymentOrder | null>(initialOrder ?? null);
  const [polling, setPolling] = useState(false);
  const [pollCount, setPollCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PaymentReceiptData | null>(null);
  const [busyReceipt, setBusyReceipt] = useState(false);
  const [receiptFeedback, setReceiptFeedback] = useState<string | null>(null);

  const checkStatus = useCallback(async () => {
    setPolling(true);
    setError(null);
    try {
      const updated = await syncGatewayOrder(orderId);
      setOrder(updated);
      if (updated.status === 'SUCCESS') {
        await refreshAll();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify payment status yet.');
    } finally {
      setPolling(false);
    }
  }, [orderId, refreshAll, syncGatewayOrder]);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  useEffect(() => {
    if (!order) return;
    const isPending = order.status === 'CREATED' || order.status === 'PENDING' || order.status === 'PROCESSING';
    if (!isPending || pollCount >= MAX_POLL_ATTEMPTS) return;

    const timer = setTimeout(() => {
      setPollCount((c) => c + 1);
      void checkStatus();
    }, 3000);
    return () => clearTimeout(timer);
  }, [order, pollCount, checkStatus]);

  const handleViewReceipt = async () => {
    if (!order) return;
    setBusyReceipt(true);
    setError(null);
    try {
      const data = await pgApi.getGatewayOrderReceipt(order.id);
      setReceipt(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Receipt unavailable.');
    } finally {
      setBusyReceipt(false);
    }
  };

  const handleReceiptPdfAction = async (action: PdfAction) => {
    if (!order || order.status !== 'SUCCESS') return;
    setBusyReceipt(true);
    setError(null);
    try {
      const res = await downloadAndReportReceiptPdf({
        gatewayOrderId: order.id,
        receiptNumber: order.receiptNumber || order.merchantTxnId,
        inline: action === 'VIEW',
        action,
      });
      setReceiptFeedback(formatPdfActionFeedback('receipt', res));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process receipt PDF.');
    } finally {
      setBusyReceipt(false);
    }
  };

  const handleInvoicePdfAction = async (action: PdfAction) => {
    if (!order || order.status !== 'SUCCESS') return;
    setBusyReceipt(true);
    setError(null);
    try {
      const res = await downloadAndReportInvoicePdf(order.invoiceId, order.invoiceNumber, {
        gatewayOrderId: order.id,
        inline: action === 'VIEW',
        action,
      });
      setReceiptFeedback(formatPdfActionFeedback('invoice', res));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process invoice PDF.');
    } finally {
      setBusyReceipt(false);
    }
  };

  const handleShareReceiptText = async () => {
    if (!order) return;
    await Share.share({
      title: `GrihaSutra Rent Receipt ${order.receiptNumber || order.merchantTxnId}`,
      message: `Payment Received: ${formatINR(order.amount)} for ${order.propertyName} (Room ${order.roomNumber}). Txn: ${order.providerPaymentId || order.merchantTxnId}. Receipt: ${order.receiptNumber || '-'}`,
    }).catch(() => undefined);
  };

  if (!order && polling) {
    return <LoadingView fullscreen message="Verifying payment status with GrihaSutra..." />;
  }

  const status = order?.status ?? 'PROCESSING';
  const isPending = status === 'CREATED' || status === 'PENDING' || status === 'PROCESSING';
  const isSuccess = status === 'SUCCESS';
  const isCancelled = status === 'CANCELLED';

  return (
    <AppScreen>
      {error ? <ErrorBanner message={error} onRetry={checkStatus} onDismiss={() => setError(null)} /> : null}
      {receiptFeedback ? (
        <AppCard highlighted>
          <Text style={TYPOGRAPHY.bodyMedium}>{receiptFeedback}</Text>
        </AppCard>
      ) : null}

      {isPending ? (
        <AppCard highlighted style={styles.card}>
          <View style={styles.centerBlock}>
            <Ionicons name="time-outline" size={44} color={COLORS.tangerine} />
            <Text style={TYPOGRAPHY.h2} testID="payment-processing-title">
              Processing Payment
            </Text>
            <Text style={styles.centerSub}>
              Waiting for authoritative Easebuzz & bank confirmation. GrihaSutra never marks a payment successful until verified by the backend.
            </Text>
            <StatusBadge label={status} tone="accent" />
          </View>
          {order ? (
            <View style={styles.breakdownBox}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Amount</Text>
                <Text style={styles.detailVal}>{formatINR(order.amount)}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Order Reference</Text>
                <Text style={styles.detailVal}>{order.merchantTxnId}</Text>
              </View>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Method</Text>
                <Text style={styles.detailVal}>{order.selectedMethod.replace('_', ' ')}</Text>
              </View>
            </View>
          ) : null}
          <AppButton
            label={polling ? 'Checking Status...' : 'Check Status Now'}
            onPress={() => void checkStatus()}
            loading={polling}
            testID="check-payment-status-button"
          />
          <AppButton
            label="Back to My Rent"
            variant="secondary"
            onPress={() => navigation.navigate('ResidentTabs')}
          />
        </AppCard>
      ) : null}

      {isSuccess && order ? (
        <>
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={48} color={COLORS.tangerine} />
            <Text style={styles.successTag}>BACKEND VERIFIED • OFFICIAL</Text>
            <Text style={styles.successTitle} testID="payment-received-title">
              Payment Received
            </Text>
            <Text style={styles.successAmount}>{formatINR(order.amount)}</Text>
          </View>

          <AppCard style={styles.card}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Transaction ID</Text>
              <Text style={styles.detailVal}>
                {order.providerPaymentId || order.bankRefNum || order.merchantTxnId}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Order Reference</Text>
              <Text style={styles.detailVal}>{order.merchantTxnId}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payment Method</Text>
              <Text style={styles.detailVal}>{order.selectedMethod.replace('_', ' ')}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payment Date & Time</Text>
              <Text style={styles.detailVal}>
                {order.paidAt ? new Date(order.paidAt).toLocaleString('en-IN') : formatDateShort(order.createdAt)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Property</Text>
              <Text style={styles.detailVal}>{order.propertyName}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Room & Bed</Text>
              <Text style={styles.detailVal}>
                Room {order.roomNumber} / Bed {order.bedCode}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payment Receipt</Text>
              <Text style={styles.detailVal}>{order.receiptNumber || '-'}</Text>
            </View>
          </AppCard>

          <View style={styles.actionRow}>
            <AppButton
              label="View Receipt"
              variant="secondary"
              onPress={handleViewReceipt}
              loading={busyReceipt}
              testID="gateway-view-receipt-button"
              style={styles.flexBtn}
            />
            <AppButton
              label="Download Payment Receipt"
              onPress={() => void handleReceiptPdfAction('DOWNLOAD')}
              loading={busyReceipt}
              testID="gateway-download-receipt-button"
              style={styles.flexBtn}
            />
          </View>
          <View style={styles.actionRow}>
            <AppButton
              label="Share Receipt PDF"
              variant="secondary"
              onPress={() => void handleReceiptPdfAction('SHARE')}
              loading={busyReceipt}
              testID="gateway-share-receipt-button"
              style={styles.flexBtn}
            />
            <AppButton
              label="Print Receipt PDF"
              variant="secondary"
              onPress={() => void handleReceiptPdfAction('PRINT')}
              loading={busyReceipt}
              testID="gateway-print-receipt-button"
              style={styles.flexBtn}
            />
          </View>
          <View style={styles.actionRow}>
            <AppButton
              label="View Invoice"
              variant="secondary"
              onPress={() => void handleInvoicePdfAction('VIEW')}
              loading={busyReceipt}
              testID="gateway-view-invoice-button"
              style={styles.flexBtn}
            />
            <AppButton
              label="Download Invoice"
              onPress={() => void handleInvoicePdfAction('DOWNLOAD')}
              loading={busyReceipt}
              testID="gateway-download-invoice-button"
              style={styles.flexBtn}
            />
          </View>
          <View style={styles.actionRow}>
            <AppButton
              label="Share Invoice PDF"
              variant="secondary"
              onPress={() => void handleInvoicePdfAction('SHARE')}
              loading={busyReceipt}
              testID="gateway-share-invoice-button"
              style={styles.flexBtn}
            />
            <AppButton
              label="Print Invoice PDF"
              variant="secondary"
              onPress={() => void handleInvoicePdfAction('PRINT')}
              loading={busyReceipt}
              testID="gateway-print-invoice-button"
              style={styles.flexBtn}
            />
          </View>
          <AppButton
            label="Share Payment Summary"
            variant="secondary"
            onPress={() => void handleShareReceiptText()}
          />
          <AppButton
            label="Back to My Rent"
            onPress={() => navigation.navigate('ResidentTabs')}
            testID="back-to-my-rent-button"
          />
        </>
      ) : null}

      {!isPending && !isSuccess && order ? (
        <AppCard highlighted style={styles.card}>
          <View style={styles.centerBlock}>
            <Ionicons
              name={isCancelled ? 'close-circle-outline' : 'alert-circle-outline'}
              size={48}
              color={COLORS.tangerineHover}
            />
            <Text style={TYPOGRAPHY.h2} testID="payment-failed-or-cancelled-title">
              {isCancelled ? 'Payment Cancelled' : 'Payment Failed'}
            </Text>
            <Text style={styles.centerSub}>
              {order.failureReason ||
                (isCancelled
                  ? 'You cancelled the payment before completion. Your rent balance was not deducted.'
                  : 'The transaction could not be completed by the bank or gateway.')}
            </Text>
            <StatusBadge label={order.status} tone="accent" />
          </View>

          <View style={styles.breakdownBox}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Order Reference</Text>
              <Text style={styles.detailVal}>{order.merchantTxnId}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Amount</Text>
              <Text style={styles.detailVal}>{formatINR(order.amount)}</Text>
            </View>
          </View>

          <AppButton
            label="Try Payment Again"
            onPress={() => navigation.replace('GatewayCheckout', { invoiceId: order.invoiceId })}
            testID="retry-gateway-payment-button"
          />
          <AppButton
            label="Back to My Rent"
            variant="secondary"
            onPress={() => navigation.navigate('ResidentTabs')}
          />
        </AppCard>
      ) : null}

      <Modal
        visible={Boolean(receipt)}
        transparent
        animationType="slide"
        onRequestClose={() => setReceipt(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {receipt ? (
              <ScrollView contentContainerStyle={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.receiptTag}>OFFICIAL RENT RECEIPT</Text>
                    <Text style={styles.receiptNum}>{receipt.receiptNumber}</Text>
                  </View>
                  <StatusBadge label={receipt.status} tone="accent" />
                </View>
                <View style={styles.breakdownBox}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Resident</Text>
                    <Text style={styles.detailVal}>{receipt.residentName}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Property</Text>
                    <Text style={styles.detailVal}>{receipt.propertyName}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Room / Bed</Text>
                    <Text style={styles.detailVal}>
                      Room {receipt.roomNumber} / Bed {receipt.bedNumber}
                    </Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Method</Text>
                    <Text style={styles.detailVal}>{receipt.paymentMethod.replace('_', ' ')}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Reference</Text>
                    <Text style={styles.detailVal}>{receipt.referenceNumber || '-'}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Amount Paid</Text>
                    <Text style={styles.detailVal}>{formatINR(receipt.amount)}</Text>
                  </View>
                </View>
                <AppButton label="Close" onPress={() => setReceipt(null)} />
              </ScrollView>
            ) : null}
          </View>
        </View>
      </Modal>
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  card: { gap: SPACING.sm },
  centerBlock: { alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.sm },
  centerSub: { fontSize: 13, color: COLORS.midnightNavyMuted, textAlign: 'center' },
  breakdownBox: {
    backgroundColor: COLORS.iceBlueLight,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.navyBorder,
    padding: SPACING.sm,
    gap: 6,
  },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACING.sm },
  detailLabel: { fontSize: 13, color: COLORS.midnightNavyMuted },
  detailVal: { fontSize: 13, fontWeight: '700', color: COLORS.midnightNavy, flexShrink: 1, textAlign: 'right' },
  successBanner: {
    backgroundColor: COLORS.midnightNavy,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: 4,
  },
  successTag: { fontSize: 11, fontWeight: '700', color: COLORS.tangerine, letterSpacing: 0.6 },
  successTitle: { fontSize: 22, fontWeight: '700', color: COLORS.iceBlue },
  successAmount: { fontSize: 30, fontWeight: '700', color: COLORS.tangerine, marginTop: 4 },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  flexBtn: { flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(20, 43, 74, 0.58)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: COLORS.iceBlue,
    borderTopLeftRadius: RADII.lg,
    borderTopRightRadius: RADII.lg,
    maxHeight: '85%',
  },
  modalContent: { padding: SPACING.lg, gap: SPACING.md },
  modalHeader: {
    backgroundColor: COLORS.midnightNavy,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  receiptTag: { fontSize: 10, fontWeight: '700', color: COLORS.tangerine },
  receiptNum: { fontSize: 16, fontWeight: '700', color: COLORS.iceBlue },
});
