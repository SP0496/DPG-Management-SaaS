import Building2 from 'lucide-react-native/icons/building-2';
import CircleAlert from 'lucide-react-native/icons/circle-alert';
import Clock from 'lucide-react-native/icons/clock';
import CircleCheck from 'lucide-react-native/icons/circle-check';
import Info from 'lucide-react-native/icons/info';
import React, { ReactNode, createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import ChevronRight from 'lucide-react-native/icons/chevron-right';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ResidentStackParamList } from '../../navigation/ResidentNavigator';
import { usePortalData } from '../../context/PortalDataContext';

export const useTenantNav = () =>
  useNavigation<NativeStackNavigationProp<ResidentStackParamList>>();

export const money = (amount?: number | null) =>
  amount == null
    ? '—'
    : '₹' + amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const colors = {
  primary: '#635BFF',
  link: '#463ED1',
  tint: '#EBEAFF',
  surface: '#F5F7FA',
  line: '#E5E7EB',
  ink: '#111827',
  muted: '#6B7280',
  success: '#065F46',
  warning: '#92400E',
  negative: '#DC2626',
};

const { primary, link, tint, surface, line, ink, muted, negative } = colors;

export const t = StyleSheet.create({
  page: { backgroundColor: surface, flex: 1 },
  body: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20, color: ink, flexShrink: 1 },
  muted: { fontFamily: 'Inter', fontSize: 14, lineHeight: 20, color: muted, flexShrink: 1 },
  small: { fontFamily: 'Inter', fontSize: 12, lineHeight: 16, color: muted, flexShrink: 1 },
  value: {
    fontFamily: 'InterSemiBold',
    fontSize: 13,
    lineHeight: 18,
    color: ink,
    flexShrink: 1,
    fontVariant: ['tabular-nums'],
  },
  title: { fontFamily: 'InterSemiBold', fontSize: 16, lineHeight: 22, color: ink, flexShrink: 1 },
  heading: {
    fontFamily: 'InterBold',
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.3,
    color: ink,
    flexShrink: 1,
  },
  amount: {
    fontFamily: 'InterBold',
    fontSize: 30,
    lineHeight: 36,
    color: ink,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  link: { fontFamily: 'InterSemiBold', fontSize: 13, lineHeight: 18, color: link, flexShrink: 1 },
  mono: { fontFamily: 'TenantMono', letterSpacing: 0.2, color: ink, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  list: { gap: 12 },
  col: { flex: 1, gap: 4 },
  center: { alignItems: 'center', gap: 8 },
  line: { height: 1, backgroundColor: line },
  subheading: { fontFamily: 'InterSemiBold', fontSize: 18, lineHeight: 24, letterSpacing: -0.2, color: ink, flexShrink: 1 },
  icon: { width: 40, height: 40, borderRadius: 12, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' },
  inset: { padding: 12, gap: 4, borderRadius: 12, backgroundColor: '#F9FAFB', borderWidth: 1, borderColor: line },
  info: { padding: 12, borderRadius: 12, backgroundColor: tint, gap: 8 },
  card: {
    shadowColor: ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: line,
    backgroundColor: '#fff',
    gap: 12,
  },
  pad: {
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: 20,
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
  },
  button: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: primary,
    borderRadius: 12,
  },
  input: {
    padding: 12,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 12,
    minHeight: 48,
    backgroundColor: '#fff',
    fontFamily: 'Inter',
    fontSize: 15,
    color: ink,
  },
  footer: {
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: line,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  footerInner: {
    maxWidth: 430,
    width: '100%',
    alignSelf: 'center',
    gap: 8,
  },
});

export function useCompactLayout() {
  const { width, fontScale } = useWindowDimensions();
  return Math.min(width, 430) / fontScale < 360;
}

/**
 * Tracks the live soft-keyboard height on Android API 35/36 edge-to-edge windows,
 * where `adjustResize` alone does not shrink ScrollViews. Guarded against double
 * offsets by comparing reported window height changes against the keyboard height.
 */
function useAndroidKeyboardInset() {
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [keyboardTop, setKeyboardTop] = useState(0);
  const baseHeightRef = useRef<number | null>(null);
  const currentHeightRef = useRef<number | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const onShow = Keyboard.addListener('keyboardDidShow', (event) => {
      const endHeight = event.endCoordinates?.height ?? 0;
      const endScreenY = event.endCoordinates?.screenY ?? 0;
      const base = baseHeightRef.current;
      const curr = currentHeightRef.current;
      // If the native container already shrank by most of the keyboard height, avoid double-offsetting.
      if (base != null && curr != null && base - curr > endHeight * 0.5) {
        setKeyboardHeight(0);
        setKeyboardTop(endScreenY);
        return;
      }
      setKeyboardHeight(endHeight);
      setKeyboardTop(endScreenY);
    });
    const onHide = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
      setKeyboardTop(0);
    });
    return () => {
      onShow.remove();
      onHide.remove();
    };
  }, []);

  const onContainerLayout = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    currentHeightRef.current = h;
    if (keyboardHeight === 0 && (baseHeightRef.current == null || h > baseHeightRef.current)) {
      baseHeightRef.current = h;
    }
  };

  return { keyboardHeight, keyboardTop, onContainerLayout };
}

type TenantScrollCtx = {
  scrollToInput: (input: TextInput | null) => void;
};

const TenantScrollContext = createContext<TenantScrollCtx | null>(null);

function useScrollToFocusedInput(
  scrollRef: React.RefObject<ScrollView | null>,
  keyboardHeight: number,
  keyboardTop: number
) {
  const { height: windowHeight } = useWindowDimensions();
  const scrollOffsetRef = useRef(0);
  const activeInputRef = useRef<TextInput | null>(null);
  const keyboardHeightRef = useRef(keyboardHeight);
  const keyboardTopRef = useRef(keyboardTop);
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  keyboardHeightRef.current = keyboardHeight;
  keyboardTopRef.current = keyboardTop;

  const clearTimers = () => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  };

  const runMeasureAndScroll = (input: TextInput | null) => {
    if (!input) return;
    const scroll = scrollRef.current;
    if (!scroll || typeof input.measureInWindow !== 'function') return;
    const scrollMeasurable = scroll as unknown as {
      measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
      scrollTo?: (opts: { y: number; animated: boolean }) => void;
    };
    if (
      typeof scrollMeasurable.scrollTo !== 'function' ||
      typeof scrollMeasurable.measureInWindow !== 'function'
    ) {
      return;
    }
    input.measureInWindow((_ix, iy, _iw, ih) => {
      scrollMeasurable.measureInWindow?.((_sx, sy, _sw, sh) => {
        const kbHeight = Platform.OS === 'android' ? keyboardHeightRef.current : 0;
        const kbTop = Platform.OS === 'android' ? keyboardTopRef.current : 0;
        const kbEdge = kbTop > 0 ? kbTop : windowHeight - kbHeight;
        // Reserve room above Gboard toolbar/suggestion strip so the focused field is fully visible.
        const visibleBottom = Math.min(sy + sh, kbEdge) - 48;
        const fieldBottom = iy + ih;
        if (fieldBottom > visibleBottom) {
          scrollMeasurable.scrollTo?.({
            y: Math.max(0, scrollOffsetRef.current + (fieldBottom - visibleBottom) + 20),
            animated: true,
          });
        } else if (iy < sy + 16) {
          scrollMeasurable.scrollTo?.({
            y: Math.max(0, scrollOffsetRef.current - (sy + 16 - iy)),
            animated: true,
          });
        }
      });
    });
  };

  const scheduleScroll = (input: TextInput | null) => {
    if (!input) return;
    clearTimers();
    // Run once quickly and once after expanded paddingBottom finishes laying out.
    timersRef.current = [
      setTimeout(() => runMeasureAndScroll(input), 120),
      setTimeout(() => runMeasureAndScroll(input), 320),
    ];
  };

  useEffect(() => {
    if ((keyboardHeight > 0 || keyboardTop > 0) && activeInputRef.current) {
      scheduleScroll(activeInputRef.current);
    } else if (keyboardHeight === 0 && keyboardTop === 0) {
      activeInputRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyboardHeight, keyboardTop]);

  useEffect(() => clearTimers, []);

  const scrollToInput = (input: TextInput | null) => {
    activeInputRef.current = input;
    if (!input) return;
    if (Platform.OS !== 'android' || keyboardHeightRef.current > 0 || keyboardTopRef.current > 0) {
      scheduleScroll(input);
    }
  };

  return {
    scrollToInput,
    onScroll: (y: number) => {
      scrollOffsetRef.current = y;
    },
  };
}

export function Page({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const { error, refreshAll, refreshing, loading } = usePortalData();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView | null>(null);
  const { keyboardHeight, keyboardTop, onContainerLayout } = useAndroidKeyboardInset();
  const { scrollToInput, onScroll } = useScrollToFocusedInput(scrollRef, keyboardHeight, keyboardTop);
  const androidExtraPad = Platform.OS === 'android' ? keyboardHeight : 0;

  return (
    <View style={t.page} onLayout={onContainerLayout}>
      <KeyboardAvoidingView style={t.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <TenantScrollContext.Provider value={{ scrollToInput }}>
          <ScrollView
            ref={scrollRef}
            style={{ flex: 1 }}
            contentContainerStyle={[
              t.pad,
              {
                flexGrow: 1,
                paddingBottom:
                  androidExtraPad > 0
                    ? androidExtraPad + Math.max(insets.bottom, 16) + 56
                    : Math.max(insets.bottom + 16, 28),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            automaticallyAdjustKeyboardInsets
            onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y)}
            scrollEventThrottle={32}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} />}
          >
            {error && (
              <View accessibilityRole="alert" style={t.card}>
                <Text style={[t.body, { color: negative }]}>{error}</Text>
                <Link onPress={refreshAll}>Retry</Link>
              </View>
            )}
            {loading ? <ActivityIndicator accessibilityLabel="Loading" color={primary} /> : children}
          </ScrollView>
        </TenantScrollContext.Provider>
        {footer && keyboardHeight === 0 ? (
          <View style={[t.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <View style={t.footerInner}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

export function Sheet({
  children,
  title,
  close,
  footer,
  headerRight,
  hideClose,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  footer?: ReactNode;
  headerRight?: ReactNode;
  hideClose?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const compact = useCompactLayout();
  const scrollRef = useRef<ScrollView | null>(null);
  const { keyboardHeight, keyboardTop, onContainerLayout } = useAndroidKeyboardInset();
  const { scrollToInput, onScroll } = useScrollToFocusedInput(scrollRef, keyboardHeight, keyboardTop);
  const androidExtraPad = Platform.OS === 'android' ? keyboardHeight : 0;

  return (
    <Modal visible onRequestClose={close} animationType="slide">
      <SafeAreaView style={t.page} edges={['top', 'left', 'right']}>
        <View
          style={[
            t.row,
            { backgroundColor: '#fff', paddingHorizontal: compact ? 8 : 16, paddingVertical: 4, borderBottomWidth: 1, borderColor: line },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            onPress={close}
          >
            <ArrowLeft size={22} color={ink} />
          </Pressable>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
            style={[
              t.title,
              {
                flex: 1,
                fontSize: compact ? 15 : 16,
                textAlign: headerRight ? 'left' : 'center',
              },
            ]}
          >
            {title}
          </Text>
          {headerRight ?? (hideClose ? <View style={{ width: 48 }} /> : <Link onPress={close}>Close</Link>)}
        </View>
        <View style={t.page} onLayout={onContainerLayout}>
          <KeyboardAvoidingView
            style={t.page}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <TenantScrollContext.Provider value={{ scrollToInput }}>
              <ScrollView
                ref={scrollRef}
                style={{ flex: 1 }}
                contentContainerStyle={[
                  t.pad,
                  {
                    flexGrow: 1,
                    paddingBottom:
                      androidExtraPad > 0
                        ? androidExtraPad + Math.max(insets.bottom, 16) + 56
                        : Math.max(insets.bottom + 16, 28),
                  },
                ]}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                automaticallyAdjustKeyboardInsets
                onScroll={(e) => onScroll(e.nativeEvent.contentOffset.y)}
                scrollEventThrottle={32}
              >
                {children}
              </ScrollView>
            </TenantScrollContext.Provider>
            {footer && keyboardHeight === 0 ? (
              <View style={[t.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
                <View style={t.footerInner}>{footer}</View>
              </View>
            ) : null}
          </KeyboardAvoidingView>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

type Action = {
  children: ReactNode;
  onPress: () => void;
  testID?: string;
  disabled?: boolean;
  icon?: ReactNode;
};

export function Button({
  children,
  onPress,
  testID,
  disabled,
  secondary,
  danger,
  icon,
}: Action & { secondary?: boolean; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        t.button,
        secondary && { backgroundColor: '#fff', borderWidth: 1, borderColor: line },
        danger && { backgroundColor: negative },
        { opacity: disabled ? 0.45 : pressed ? 0.8 : 1 },
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        {icon}
        <Text
          style={[t.value, { fontSize: 15, lineHeight: 20, color: secondary ? link : '#fff', textAlign: 'center' }]}
        >
          {children}
        </Text>
      </View>
    </Pressable>
  );
}

export function Link({ children, onPress, testID, disabled }: Action) {
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      disabled={disabled}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      style={{ flexShrink: 1, minWidth: 48, minHeight: 48, justifyContent: 'center', alignItems: 'center' }}
    >
      <Text style={[t.link, disabled && { color: muted }]}>{children}</Text>
    </Pressable>
  );
}

export function Item({ children, onPress, testID }: Action) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      testID={testID}
      style={[t.row, { minHeight: 48 }]}
    >
      <Text style={[t.body, { fontFamily: 'InterMedium' }]}>{children}</Text>
      <ChevronRight size={18} color={muted} />
    </Pressable>
  );
}

export function Pair({ label, children, tone }: { label: string; children: ReactNode; tone?: 'good' | 'bad' | 'wait' | 'link' }) {
  const valueColor =
    tone === 'good' ? colors.success : tone === 'bad' ? colors.negative : tone === 'wait' ? colors.warning : tone === 'link' ? colors.link : ink;
  return (
    <View style={[t.row, { flexWrap: 'wrap', rowGap: 4 }]}>
      <Text style={t.muted}>{label}</Text>
      <Text selectable style={[t.value, { maxWidth: '100%', color: valueColor }]}>
        {children ?? '—'}
      </Text>
    </View>
  );
}

export function InfoBox({ children }: { children: ReactNode }) {
  return (
    <View style={[t.inset, { flexDirection: 'row', alignItems: 'flex-start', gap: 10, backgroundColor: '#fff' }]}>
      <Info size={18} color={primary} style={{ marginTop: 1 }} />
      <Text style={[t.small, { flex: 1, lineHeight: 18 }]}>{children}</Text>
    </View>
  );
}

const tones = {
  good: ['#ECFDF5', '#065F46'],
  bad: ['#FEF2F2', '#991B1B'],
  wait: ['#FFFBEB', '#92400E'],
  info: [tint, link],
};

export function Badge({
  children,
  tone = 'info',
  testID,
}: {
  children: ReactNode;
  tone?: keyof typeof tones;
  testID?: string;
}) {
  const [backgroundColor, color] = tones[tone];
  const Icon = tone === 'good' ? CircleCheck : tone === 'wait' ? Clock : CircleAlert;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 4,
        maxWidth: '60%',
        backgroundColor,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 4,
      }}
    >
      {tone !== 'info' && <Icon size={14} color={color} />}
      <Text
        testID={testID}
        style={[
          t.value,
          {
            flexShrink: 0,
            maxWidth: tone === 'info' ? '100%' : '85%',
            color,
            fontSize: 11,
            lineHeight: 16,
            letterSpacing: 0.2,
          },
        ]}
      >
        {children}
      </Text>
    </View>
  );
}

export function ReceiptHeading({ title, subtitle = 'Official Payment Receipt' }: { title: string; subtitle?: string }) {
  return (
    <View style={[t.row, { justifyContent: 'flex-start', gap: 12, flex: 1 }]}>
      <View style={[t.icon, { backgroundColor: primary }]}>
        <Building2 size={20} color="#fff" />
      </View>
      <View style={t.col}>
        <Text style={t.title}>{title}</Text>
        <Text style={t.small}>{subtitle}</Text>
      </View>
    </View>
  );
}

export function Field({ label, onFocus, ...props }: TextInputProps & { label: string }) {
  const scrollCtx = useContext(TenantScrollContext);
  const inputRef = useRef<TextInput | null>(null);
  return (
    <View style={{ gap: 6 }}>
      <Text style={t.value}>{label}</Text>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        placeholderTextColor={muted}
        style={[t.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }]}
        onFocus={(e) => {
          scrollCtx?.scrollToInput(inputRef.current);
          onFocus?.(e);
        }}
        {...props}
      />
    </View>
  );
}

export function Choices<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  label?: (option: T) => string;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((option) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: value === option }}
          key={option}
          onPress={() => onChange(option)}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 10,
            minHeight: 48,
            minWidth: 48,
            maxWidth: '100%',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 24,
            backgroundColor: value === option ? primary : '#fff',
            borderWidth: 1,
            borderColor: value === option ? primary : line,
          }}
        >
          <Text style={[t.value, value === option && { color: '#fff' }]}>
            {label ? label(option) : option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function HorizontalChoices<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  label?: (option: T) => string;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 2 }}
    >
      {options.map((option) => (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: value === option }}
          key={option}
          onPress={() => onChange(option)}
          style={{
            paddingHorizontal: 16,
            paddingVertical: 10,
            minHeight: 48,
            minWidth: 48,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 24,
            backgroundColor: value === option ? primary : '#fff',
            borderWidth: 1,
            borderColor: value === option ? primary : line,
          }}
        >
          <Text numberOfLines={1} style={[t.value, value === option && { color: '#fff' }]}>
            {label ? label(option) : option}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}
