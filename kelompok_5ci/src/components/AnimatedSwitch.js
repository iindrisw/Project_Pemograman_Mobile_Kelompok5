import React, { useEffect, useRef } from 'react';
import { Animated, Pressable } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

/* Toggle buatan sendiri: knob memantul + melar saat ditekan, warna track berubah halus */
export default function AnimatedSwitch({ value, onValueChange, label }) {
  const { theme } = useTheme();
  const anim = useRef(new Animated.Value(value ? 1 : 0)).current;
  const press = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(anim, { toValue: value ? 1 : 0, friction: 6, tension: 80, useNativeDriver: false }).start();
  }, [value, anim]);

  const tekan = (toValue) =>
    Animated.spring(press, { toValue, speed: 30, bounciness: 8, useNativeDriver: false }).start();

  const offColor = theme.mode === 'dark' ? '#4A3E33' : '#D9D0C5';
  const trackColor = anim.interpolate({ inputRange: [0, 1], outputRange: [offColor, theme.primary], extrapolate: 'clamp' });
  const knobWidth = press.interpolate({ inputRange: [0, 1], outputRange: [22, 27] });
  const knobX = Animated.subtract(
    anim.interpolate({ inputRange: [0, 1], outputRange: [3, 21] }),
    Animated.multiply(anim, press.interpolate({ inputRange: [0, 1], outputRange: [0, 5] })),
  );

  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      onPressIn={() => tekan(1)}
      onPressOut={() => tekan(0)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      hitSlop={8}
    >
      <Animated.View style={{ width: 46, height: 28, borderRadius: 14, justifyContent: 'center', backgroundColor: trackColor }}>
        <Animated.View
          style={{ width: knobWidth, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF', transform: [{ translateX: knobX }] }}
        />
      </Animated.View>
    </Pressable>
  );
}
