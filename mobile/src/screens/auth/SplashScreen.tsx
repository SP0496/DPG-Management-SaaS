import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  Easing, ReduceMotion, runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue,
  withDelay, withSequence, withTiming,
} from 'react-native-reanimated';
import { PALETTE } from '../../theme/colors';

export function SplashScreen({ onFinish }: { onFinish: () => void }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(reduced ? 1 : 1.3);
  const opacity = useSharedValue(0);
  const tagline = useSharedValue(0);

  useEffect(() => {
    // Export 48 holds the final frame from 84% until the end of the 2.5s reveal.
    const easeOut = Easing.bezier(0, 0, 0.58, 1);
    if (reduced) {
      const fade = { duration: 240, easing: easeOut, reduceMotion: ReduceMotion.Never };
      opacity.value = withTiming(1, fade);
      tagline.value = withTiming(1, fade, finished => {
        if (finished) runOnJS(onFinish)();
      });
      return;
    }

    const easing = Easing.bezier(0.16, 1, 0.3, 1);
    opacity.value = withDelay(300, withTiming(1, { duration: 900, easing }));
    scale.value = withDelay(300, withSequence(
      withTiming(1.025, { duration: 900, easing }),
      withTiming(1, { duration: 400, easing }),
    ));
    tagline.value = withDelay(1800, withSequence(
      withTiming(1, { duration: 300, easing: easeOut }),
      withDelay(400, withTiming(1, { duration: 0 }, finished => {
        if (finished) runOnJS(onFinish)();
      })),
    ));
  }, [onFinish, reduced, scale, opacity, tagline]);

  const logoStyle = useAnimatedStyle(() => ({
    opacity: opacity.value, transform: [{ scale: scale.value }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: tagline.value, transform: [{ translateY: reduced ? 0 : 6 * (1 - tagline.value) }],
  }));

  return (
    <View style={styles.container}>
      <Animated.Image source={require('../../../assets/splash-brand.png')} resizeMode="contain"
        accessibilityLabel="GrihaSutra logo" testID="splash-brand-logo" style={[styles.logo, logoStyle]} />
      <Animated.Text style={[styles.tagline, textStyle]}>A smarter way to manage your PG</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: PALETTE.canvas },
  logo: { width: 260, maxWidth: '76%', aspectRatio: 4 },
  tagline: { marginTop: 16, fontFamily: 'Inter', fontSize: 16, lineHeight: 24, color: PALETTE.muted },
});
