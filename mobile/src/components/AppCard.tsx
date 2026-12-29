import React, { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { COLORS, PALETTE } from '../theme/colors';
import { RADII, SPACING } from '../theme/tokens';

interface AppCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  highlighted?: boolean;
  onPress?: () => void;
  testID?: string;
}

export const AppCard: React.FC<AppCardProps> = ({
  children,
  style,
  highlighted = false,
  onPress,
  testID,
}) => {
  const cardStyle = [
    styles.card,
    highlighted ? styles.highlighted : styles.standard,
    style,
  ];

  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [...cardStyle, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View style={cardStyle} testID={testID}>
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    padding: SPACING.lg,
    borderWidth: 1,
  },
  standard: {
    backgroundColor: COLORS.iceBlueLight,
    borderColor: COLORS.navyBorder,
  },
  highlighted: {
    backgroundColor: PALETTE.brandSoft,
    borderColor: PALETTE.brandBorder,
  },
  pressed: {
    backgroundColor: COLORS.iceBlueShade,
  },
});
