import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PALETTE } from '../theme/colors';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';

interface SectionHeaderProps {
  title: string;
  wrap?: boolean;
  secondaryAction?: React.ReactNode;
  actionLabel?: string;
  onActionPress?: () => void;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  wrap,
  secondaryAction,
  actionLabel,
  onActionPress,
}) => {
  return (
    <View style={[styles.row, wrap && styles.wrap]}>
      <Text accessibilityRole="header" style={[TYPOGRAPHY.h2, wrap ? styles.wrappingTitle : styles.title]}>{title}</Text>
      {secondaryAction}
      {actionLabel && onActionPress ? (
        <Pressable accessibilityRole="button" style={styles.actionButton} onPress={onActionPress}>
          <Text style={styles.action}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
    gap: SPACING.md,
  },
  wrap: { flexWrap: 'wrap', rowGap: SPACING.xs },
  wrappingTitle: { flexGrow: 1, maxWidth: '100%' },
  title: { flex: 1, minWidth: 0 },
  actionButton: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  action: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'right',
    color: PALETTE.brand,
  },
});
