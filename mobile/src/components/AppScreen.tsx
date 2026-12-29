import React, { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COLORS } from '../theme/colors';
import { SPACING } from '../theme/tokens';

interface AppScreenProps {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  scrollable?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentStyle?: StyleProp<ViewStyle>;
  edges?: ('top' | 'bottom' | 'left' | 'right')[];
}

export const AppScreen: React.FC<AppScreenProps> = ({
  children,
  header,
  footer,
  scrollable = true,
  refreshing = false,
  onRefresh,
  contentStyle,
  edges = ['left', 'right'],
}) => {
  const {height, fontScale} = useWindowDimensions();
  // Let actions and headings scroll when the keyboard or larger text leaves little space.
  const pin = height / fontScale >= 620;
  return (
    <SafeAreaView style={styles.safeArea} edges={edges}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {pin && header ? <View style={styles.header}>{header}</View> : null}
        {scrollable ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={[styles.scrollContent, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={COLORS.midnightNavy}
                  colors={[COLORS.midnightNavy]}
                />
              ) : undefined
            }
          >
            {!pin && header}
            {children}
            {!pin && footer}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.staticContent, contentStyle]}>
            {!pin && header}
            {children}
            {!pin && footer}
          </View>
        )}
        {pin && footer ? <View style={styles.footer}>{footer}</View> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  header: {paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm},
  footer: {padding: SPACING.md, gap: SPACING.sm, backgroundColor: COLORS.iceBlue, borderTopWidth: 1, borderColor: COLORS.navyBorder},
  safeArea: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.md,
  },
  staticContent: {
    padding: SPACING.lg,
  },
});
