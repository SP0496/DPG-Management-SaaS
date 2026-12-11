import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/colors';
import { SPACING, TYPOGRAPHY } from '../theme/tokens';

interface SectionHeaderProps {
  title: string;
  actionLabel?: string;
  onActionPress?: () => void;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  actionLabel,
  onActionPress,
}) => {
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={[TYPOGRAPHY.h2, styles.title]}>{title}</Text>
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
  title: { flex: 1, minWidth: 0 },
  actionButton: { minHeight: 44, justifyContent: 'center', flexShrink: 1 },
  action: {
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'right',
    color: COLORS.tangerineHover,
  },
});
