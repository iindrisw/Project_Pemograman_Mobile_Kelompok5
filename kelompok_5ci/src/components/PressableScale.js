import React, { useRef } from 'react';
import { Animated, Pressable } from 'react-native';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/* Tombol/kartu kenyal: mengecil saat ditekan, memantul saat dilepas */
export default function PressableScale({ children, style, scaleTo = 0.93, onPressIn, onPressOut, ...rest }) {
  const scale = useRef(new Animated.Value(1)).current;

  const ke = (toValue, config) =>
    Animated.spring(scale, { toValue, useNativeDriver: true, ...config }).start();

  return (
    <AnimatedPressable
      {...rest}
      style={[style, { transform: [{ scale }] }]}
      onPressIn={(e) => {
        ke(scaleTo, { speed: 50, bounciness: 0 });
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        ke(1, { speed: 14, bounciness: 16 });
        onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}
