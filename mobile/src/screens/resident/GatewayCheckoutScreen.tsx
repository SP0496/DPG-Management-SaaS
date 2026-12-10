import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  BackHandler,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WebView, WebViewNavigation } from 'react-native-webview';
import { AppButton } from '../../components/AppButton';
import { AppCard } from '../../components/AppCard';
import { AppScreen } from '../../components/AppScreen';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingView } from '../../components/LoadingView';
import { SectionHeader } from '../../components/SectionHeader';
import { StatusBadge } from '../../components/StatusBadge';
import { usePortalData } from '../../context/PortalDataContext';
import { ResidentStackParamList } from '../../navigation/ResidentNavigator';
import {
  buildTargetedUpiUrl,
  detectInstalledUpiApps,
  isExternalPaymentScheme,
  UpiAppOption,
} from '../../services/upiApps';
import { COLORS } from '../../theme/colors';
import { RADII, SPACING, TYPOGRAPHY } from '../../theme/tokens';
import { GatewayPaymentMethod, GatewayPaymentOrder, GatewayPaymentSummary } from '../../types/domain';
import { formatDateShort, formatINR } from '../../utils/displayFormatters';

type CheckoutStep = 'SUMMARY' | 'METHOD' | 'UPI_APPS' | 'WEBVIEW';

const METHOD_META: Record<
  GatewayPaymentMethod,
  { title: string; subtitle: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  UPI: {
    title: 'UPI',
    subtitle: 'Google Pay, PhonePe, Paytm, BHIM & other UPI apps',
    icon: 'flash-outline',
  },
  DEBIT_CARD: {
    title: 'Debit Card',
    subtitle: 'Visa, Mastercard, RuPay via Easebuzz secure checkout',
    icon: 'card-outline',
  },
  CREDIT_CARD: {
    title: 'Credit Card',
    subtitle: 'Visa, Mastercard, RuPay, Amex via bank authentication',
    icon: 'card',
  },
  NET_BANKING: {
    title: 'Net Banking',
    subtitle: '50+ Indian banks via Easebuzz secure redirect',
    icon: 'business-outline',
  },
};

export const GatewayCheckoutScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<ResidentStackParamList>>();
  const route = useRoute<RouteProp<ResidentStackParamList, 'GatewayCheckout'>>();
  const { invoiceId } = route.params;

  const {
    getGatewayPaymentSummary,
    createGatewayOrder,
    notifyGatewayOrderReturn,
    mutating,
  } = usePortalData();

  const [step, setStep] = useState<CheckoutStep>('SUMMARY');
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summary, setSummary] = useState<GatewayPaymentSummary | null>(null);
  const [selectedMethod, setSelectedMethod] = useState<GatewayPaymentMethod>('UPI');
  const [upiApps, setUpiApps] = useState<UpiAppOption[]>([]);
  const [detectingUpi, setDetectingUpi] = useState(false);
  const [activeOrder, setActiveOrder] = useState<GatewayPaymentOrder | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [launchingUpi, setLaunchingUpi] = useState(false);

  const webViewRef = useRef<WebView>(null);
  const handledCallbackRef = useRef(false);
  const launchedExternalUpiOrderRef = useRef<string | null>(null);

  const loadSummary = useCallback(async () => {
    setLoadingSummary(true);
    setLocalError(null);
    try {
      const data = await getGatewayPaymentSummary(invoiceId);
      setSummary(data);
      if (data.supportedMethods.length > 0 && !data.supportedMethods.includes(selectedMethod)) {
        setSelectedMethod(data.supportedMethods[0]);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to load payment summary.');
    } finally {
      setLoadingSummary(false);
    }
  }, [getGatewayPaymentSummary, invoiceId, selectedMethod]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const loadInstalledUpiApps = useCallback(async () => {
    setDetectingUpi(true);
    try {
      const detected = await detectInstalledUpiApps();
      setUpiApps(detected);
    } finally {
      setDetectingUpi(false);
    }
  }, []);

  const navigateToStatus = useCallback(
    async (order: GatewayPaymentOrder, hint: 'RETURNED' | 'CANCELLED' | 'FAILED', reason?: string) => {
      if (handledCallbackRef.current) return;
      handledCallbackRef.current = true;
      let synced = order;
      try {
        synced = await notifyGatewayOrderReturn(order.id, { outcomeHint: hint, reason });
      } catch {
        // PaymentStatusScreen polls backend authoritatively even if return notification fails
      }
      navigation.replace('PaymentStatus', {
        orderId: synced.id,
        initialOrder: synced,
      });
    },
    [navigation, notifyGatewayOrderReturn]
  );

  // Detect return from external UPI app when Android app returns to foreground
  useEffect(() => {
    let prevState: AppStateStatus = AppState.currentState;
    const sub = AppState.addEventListener('change', (nextState) => {
      const wasBackground = prevState === 'background' || prevState === 'inactive';
      prevState = nextState;
      if (wasBackground && nextState === 'active' && launchedExternalUpiOrderRef.current && activeOrder) {
        if (launchedExternalUpiOrderRef.current === activeOrder.id) {
          launchedExternalUpiOrderRef.current = null;
          void navigateToStatus(activeOrder, 'RETURNED');
        }
      }
    });
    return () => sub?.remove?.();
  }, [activeOrder, navigateToStatus]);

  // Listen for com.pgmanagement.saas://payment-callback deep links
  useEffect(() => {
    const handleUrl = (event: { url: string }) => {
      if (!event?.url || !activeOrder) return;
      if (event.url.startsWith('com.pgmanagement.saas://payment-callback')) {
        const lower = event.url.toLowerCase();
        const hint = lower.includes('cancel')
          ? 'CANCELLED'
          : lower.includes('fail')
            ? 'FAILED'
            : 'RETURNED';
        void navigateToStatus(activeOrder, hint);
      }
    };
    const sub = Linking.addEventListener('url', handleUrl);
    return () => sub?.remove?.();
  }, [activeOrder, navigateToStatus]);

  // Android hardware back button handling across checkout steps
  useEffect(() => {
    const onBackPress = () => {
      if (step === 'WEBVIEW' && activeOrder) {
        void navigateToStatus(activeOrder, 'CANCELLED', 'Cancelled from checkout screen');
        return true;
      }
      if (step === 'UPI_APPS') {
        setStep('METHOD');
        return true;
      }
      if (step === 'METHOD') {
        setStep('SUMMARY');
        return true;
      }
      return false;
    };
    const sub = BackHandler.addEventListener('hardwareBackPress', onBackPress);
    return () => sub.remove();
  }, [step, activeOrder, navigateToStatus]);

  const startOrderAndCheckout = async (method: GatewayPaymentMethod, upiAppOption?: UpiAppOption | null) => {
    if (!summary) return;
    setLocalError(null);
    handledCallbackRef.current = false;
    const idempotencyKey = `gw-${summary.invoiceId}-${method}-${upiAppOption?.id ?? 'STD'}-${Date.now()}`;

    try {
      const order = await createGatewayOrder({
        invoiceId: summary.invoiceId,
        paymentMethod: method,
        upiApp: upiAppOption?.id,
        idempotencyKey,
      });
      setActiveOrder(order);

      // If Easebuzz Seamless UPI Intent URL was returned and user selected an app, launch directly
      if (method === 'UPI' && order.upiIntentUrl && upiAppOption?.installed) {
        const targetUrl = buildTargetedUpiUrl(order.upiIntentUrl, upiAppOption);
        setLaunchingUpi(true);
        try {
          const canOpen = await Linking.canOpenURL(targetUrl).catch(() => false);
          if (canOpen) {
            launchedExternalUpiOrderRef.current = order.id;
            await Linking.openURL(targetUrl);
            setLaunchingUpi(false);
            return;
          }
        } catch {
          launchedExternalUpiOrderRef.current = null;
        }
        setLaunchingUpi(false);
      }

      if (!order.checkoutUrl) {
        setLocalError('Easebuzz did not return a valid checkout URL. Please try again.');
        return;
      }

      setStep('WEBVIEW');
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Unable to initiate Easebuzz checkout. Check backend gateway configuration.'
      );
    }
  };

  const handleMethodContinue = async () => {
    if (selectedMethod === 'UPI') {
      setStep('UPI_APPS');
      await loadInstalledUpiApps();
      return;
    }
    await startOrderAndCheckout(selectedMethod);
  };

  const handleWebViewUrl = (url: string): boolean => {
    if (!activeOrder || !url) return true;

    if (
      url.startsWith('com.pgmanagement.saas://payment-callback') ||
      url.includes('/payments/gateway/callback/easebuzz/')
    ) {
      webViewRef.current?.stopLoading();
      const lower = url.toLowerCase();
      const hint = lower.includes('cancel')
        ? 'CANCELLED'
        : lower.includes('failure') || lower.includes('failed')
          ? 'FAILED'
          : 'RETURNED';
      void navigateToStatus(activeOrder, hint);
      return false;
    }

    if (isExternalPaymentScheme(url)) {
      webViewRef.current?.stopLoading();
      Linking.canOpenURL(url)
        .then((supported) => {
          if (!supported) {
            setLocalError('Selected UPI application is not installed on this device. Choose another UPI option or QR.');
            return;
          }
          launchedExternalUpiOrderRef.current = activeOrder.id;
          return Linking.openURL(url);
        })
        .catch(() => {
          launchedExternalUpiOrderRef.current = null;
          setLocalError('Could not launch external UPI app. Please complete payment inside Easebuzz checkout.');
        });
      return false;
    }

    return true;
  };

  const installedUpiApps = useMemo(() => upiApps.filter((a) => a.installed), [upiApps]);

  if (loadingSummary) {
    return <LoadingView fullscreen message="Preparing locked rent payment summary..." />;
  }

  if (!summary) {
    return (
      <AppScreen>
        <ErrorBanner
          message={localError ?? 'Unable to load rent invoice summary.'}
          onRetry={loadSummary}
        />
        <AppButton label="Back to My Rent" variant="secondary" onPress={() => navigation.goBack()} />
      </AppScreen>
    );
  }

  if (step === 'WEBVIEW' && activeOrder?.checkoutUrl) {
    return (
      <View style={styles.webviewContainer}>
        <View style={styles.webviewTopBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.webviewTag}>EASEBUZZ SECURE CHECKOUT</Text>
            <Text style={styles.webviewTitle} numberOfLines={1}>
              {formatINR(activeOrder.amount)} • {METHOD_META[activeOrder.selectedMethod].title}
            </Text>
          </View>
          <AppButton
            label="Cancel"
            variant="secondary"
            onPress={() =>
              void navigateToStatus(activeOrder, 'CANCELLED', 'Cancelled by resident during checkout')
            }
            testID="cancel-gateway-checkout-button"
          />
        </View>
        {localError ? <ErrorBanner message={localError} onDismiss={() => setLocalError(null)} /> : null}
        <WebView
          ref={webViewRef}
          source={{ uri: activeOrder.checkoutUrl }}
          javaScriptEnabled
          domStorageEnabled
          originWhitelist={['https://*', 'http://*', 'upi://*', 'tez://*', 'phonepe://*', 'paytmmp://*', 'bhim://*', 'intent://*']}
          onShouldStartLoadWithRequest={(req) => handleWebViewUrl(req.url)}
          onNavigationStateChange={(nav: WebViewNavigation) => {
            if (
              nav.url.startsWith('com.pgmanagement.saas://payment-callback') ||
              nav.url.includes('/payments/gateway/callback/easebuzz/')
            ) {
              handleWebViewUrl(nav.url);
            }
          }}
          testID="easebuzz-checkout-webview"
          style={styles.webview}
        />
      </View>
    );
  }

  return (
    <AppScreen>
      {localError ? <ErrorBanner message={localError} onDismiss={() => setLocalError(null)} /> : null}

      {step === 'SUMMARY' ? (
        <>
          <View style={styles.heroCard}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.heroTag}>STEP 1 • LOCKED PAYMENT SUMMARY</Text>
                <Text style={styles.heroAmount}>{formatINR(summary.outstandingAmount)}</Text>
                <Text style={styles.heroSub}>
                  {summary.invoiceNumber} • Due {formatDateShort(summary.dueDate)}
                </Text>
              </View>
              <StatusBadge label={summary.invoiceStatus} tone="accent" />
            </View>
          </View>

          <AppCard style={styles.card}>
            <SectionHeader title="Rent & Property Details (Read-Only)" />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Resident Name</Text>
              <Text style={styles.detailVal} testID="summary-resident-name">
                {summary.residentName}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Property Name</Text>
              <Text style={styles.detailVal} testID="summary-property-name">
                {summary.propertyName}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Room & Bed</Text>
              <Text style={styles.detailVal} testID="summary-room-number">
                Room {summary.roomNumber} / Bed {summary.bedCode}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>PG Management</Text>
              <Text style={styles.detailVal}>{summary.ownerBusinessName}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payment Reference</Text>
              <Text style={styles.detailVal}>{summary.paymentReferenceHint}</Text>
            </View>
          </AppCard>

          <AppCard style={styles.card}>
            <SectionHeader title="Payable Breakdown" />
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Monthly Rent</Text>
              <Text style={styles.detailVal}>{formatINR(summary.rentAmount)}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Additional Charges</Text>
              <Text style={styles.detailVal}>{formatINR(summary.additionalCharges)}</Text>
            </View>
            {summary.penaltyFee > 0 ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Late Fee</Text>
                <Text style={styles.detailVal}>{formatINR(summary.penaltyFee)}</Text>
              </View>
            ) : null}
            {summary.paidAmount > 0 ? (
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Already Paid</Text>
                <Text style={styles.detailVal}>{formatINR(summary.paidAmount)}</Text>
              </View>
            ) : null}
            <View style={styles.totalStrip}>
              <Text style={styles.totalLabel}>Payable Amount</Text>
              <Text style={styles.totalVal} testID="summary-outstanding-amount">
                {formatINR(summary.outstandingAmount)}
              </Text>
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Amount and property mapping are verified and locked by StayLedger servers.
            </Text>
          </AppCard>

          {!summary.gatewayConfigured ? (
            <AppCard highlighted>
              <Text style={TYPOGRAPHY.h3}>Easebuzz Sandbox Keys Required</Text>
              <Text style={TYPOGRAPHY.caption}>
                Easebuzz Key & Salt are not yet configured on the backend server. Configure EASEBUZZ_KEY and EASEBUZZ_SALT to launch sandbox checkout.
              </Text>
            </AppCard>
          ) : null}

          <AppButton
            label="Select Payment Method"
            onPress={() => setStep('METHOD')}
            disabled={summary.outstandingAmount <= 0}
            testID="proceed-to-payment-method-button"
          />
          <AppButton label="Back" variant="secondary" onPress={() => navigation.goBack()} />
        </>
      ) : null}

      {step === 'METHOD' ? (
        <>
          <SectionHeader title="Step 2 • Select Payment Method" />
          <AppCard highlighted style={styles.card}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Payable to {summary.ownerBusinessName}</Text>
              <Text style={styles.totalVal}>{formatINR(summary.outstandingAmount)}</Text>
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Powered by {summary.provider} • {summary.invoiceNumber}
            </Text>
          </AppCard>

          {summary.supportedMethods.map((methodKey) => {
            const meta = METHOD_META[methodKey];
            const isSelected = selectedMethod === methodKey;
            return (
              <Pressable
                key={methodKey}
                onPress={() => setSelectedMethod(methodKey)}
                testID={`payment-method-${methodKey}`}
                style={[styles.methodCard, isSelected && styles.methodCardSelected]}
              >
                <View style={styles.methodIconBox}>
                  <Ionicons
                    name={meta.icon}
                    size={22}
                    color={isSelected ? COLORS.tangerine : COLORS.midnightNavy}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={TYPOGRAPHY.h3}>{meta.title}</Text>
                  <Text style={TYPOGRAPHY.caption}>{meta.subtitle}</Text>
                </View>
                <Ionicons
                  name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                  size={22}
                  color={isSelected ? COLORS.tangerine : COLORS.midnightNavyMuted}
                />
              </Pressable>
            );
          })}

          <AppButton
            label={
              selectedMethod === 'UPI'
                ? 'Choose UPI App'
                : `Continue with ${METHOD_META[selectedMethod].title}`
            }
            onPress={handleMethodContinue}
            loading={mutating}
            testID="confirm-payment-method-button"
          />
          <AppButton label="Back to Summary" variant="secondary" onPress={() => setStep('SUMMARY')} />
        </>
      ) : null}

      {step === 'UPI_APPS' ? (
        <>
          <SectionHeader title="Step 3 • Select UPI Application" />
          <AppCard highlighted style={styles.card}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Amount Payable via UPI</Text>
              <Text style={styles.totalVal}>{formatINR(summary.outstandingAmount)}</Text>
            </View>
            <Text style={TYPOGRAPHY.caption}>
              Select an installed UPI app on your device or continue via Easebuzz UPI Checkout.
            </Text>
          </AppCard>

          {detectingUpi ? (
            <LoadingView message="Detecting installed UPI apps on your device..." />
          ) : (
            <>
              {installedUpiApps.length > 0 ? (
                installedUpiApps.map((app) => (
                  <Pressable
                    key={app.id}
                    onPress={() => void startOrderAndCheckout('UPI', app)}
                    testID={`upi-app-${app.id}`}
                    style={styles.methodCard}
                  >
                    <View style={styles.methodIconBox}>
                      <Ionicons name="phone-portrait-outline" size={22} color={COLORS.midnightNavy} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={TYPOGRAPHY.h3}>{app.name}</Text>
                      <Text style={TYPOGRAPHY.caption}>Installed • Pay securely via {app.name}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={20} color={COLORS.midnightNavy} />
                  </Pressable>
                ))
              ) : (
                <AppCard style={styles.card}>
                  <Text style={TYPOGRAPHY.h3}>No Direct UPI App Detected</Text>
                  <Text style={TYPOGRAPHY.caption}>
                    No compatible UPI app (Google Pay, PhonePe, Paytm, BHIM) was detected on this device. You can still pay via Easebuzz UPI Checkout (UPI ID / QR / Intent).
                  </Text>
                </AppCard>
              )}

              <AppButton
                label="Continue with Easebuzz UPI Checkout"
                onPress={() => void startOrderAndCheckout('UPI', null)}
                loading={mutating || launchingUpi}
                testID="easebuzz-upi-checkout-button"
              />
            </>
          )}

          <AppButton label="Change Payment Method" variant="secondary" onPress={() => setStep('METHOD')} />
        </>
      ) : null}
    </AppScreen>
  );
};

const styles = StyleSheet.create({
  heroCard: {
    backgroundColor: COLORS.midnightNavy,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
  },
  heroTag: { fontSize: 11, fontWeight: '700', color: COLORS.tangerine, letterSpacing: 0.5 },
  heroAmount: { fontSize: 28, fontWeight: '700', color: COLORS.iceBlue, marginTop: 4 },
  heroSub: { fontSize: 12, color: COLORS.iceBlueShade, marginTop: 2 },
  card: { gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.sm },
  detailLabel: { fontSize: 13, color: COLORS.midnightNavyMuted },
  detailVal: { fontSize: 13, fontWeight: '700', color: COLORS.midnightNavy, flexShrink: 1, textAlign: 'right' },
  totalStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.iceBlueShade,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginTop: 4,
  },
  totalLabel: { fontSize: 14, fontWeight: '700', color: COLORS.midnightNavy },
  totalVal: { fontSize: 18, fontWeight: '700', color: COLORS.tangerineHover },
  methodCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    backgroundColor: COLORS.iceBlueLight,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.navyBorder,
    padding: SPACING.md,
  },
  methodCardSelected: {
    borderColor: COLORS.tangerine,
    backgroundColor: COLORS.tangerineTint,
  },
  methodIconBox: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    backgroundColor: COLORS.iceBlueLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  webviewContainer: { flex: 1, backgroundColor: COLORS.iceBlue },
  webviewTopBar: {
    backgroundColor: COLORS.midnightNavy,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  webviewTag: { fontSize: 10, fontWeight: '700', color: COLORS.tangerine },
  webviewTitle: { fontSize: 14, fontWeight: '700', color: COLORS.iceBlue },
  webview: { flex: 1 },
});
