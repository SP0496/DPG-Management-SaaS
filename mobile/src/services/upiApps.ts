import { Linking, Platform } from 'react-native';

export interface UpiAppOption {
  id: 'GPAY' | 'PHONEPE' | 'PAYTM' | 'BHIM';
  name: string;
  schemePrefix: string;
  probeUrl: string;
  installed: boolean;
}

const KNOWN_UPI_APPS: Array<Omit<UpiAppOption, 'installed'>> = [
  {
    id: 'GPAY',
    name: 'Google Pay',
    schemePrefix: 'tez://upi/pay',
    probeUrl: 'tez://upi/pay',
  },
  {
    id: 'PHONEPE',
    name: 'PhonePe',
    schemePrefix: 'phonepe://pay',
    probeUrl: 'phonepe://pay',
  },
  {
    id: 'PAYTM',
    name: 'Paytm',
    schemePrefix: 'paytmmp://pay',
    probeUrl: 'paytmmp://pay',
  },
  {
    id: 'BHIM',
    name: 'BHIM UPI',
    schemePrefix: 'bhim://pay',
    probeUrl: 'bhim://pay',
  },
];

export async function detectInstalledUpiApps(): Promise<UpiAppOption[]> {
  if (Platform.OS === 'web') {
    return KNOWN_UPI_APPS.map((app) => ({ ...app, installed: false }));
  }

  const results = await Promise.all(
    KNOWN_UPI_APPS.map(async (app) => {
      try {
        const supported = await Linking.canOpenURL(app.probeUrl);
        return { ...app, installed: Boolean(supported) };
      } catch {
        return { ...app, installed: false };
      }
    })
  );

  return results;
}

export function buildTargetedUpiUrl(upiIntentUrl: string, app?: UpiAppOption | null): string {
  if (!upiIntentUrl) return '';
  if (!app) return upiIntentUrl;
  if (upiIntentUrl.startsWith('upi://pay')) {
    return app.schemePrefix + upiIntentUrl.slice('upi://pay'.length);
  }
  return upiIntentUrl;
}

export function isExternalPaymentScheme(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.startsWith('upi://') ||
    lower.startsWith('tez://') ||
    lower.startsWith('phonepe://') ||
    lower.startsWith('paytmmp://') ||
    lower.startsWith('bhim://') ||
    lower.startsWith('credpay://') ||
    lower.startsWith('intent://')
  );
}
