import React, { useCallback, useContext, useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { daftarkanGrid, sisaSplash } from './SplashTransition';

/*
 * Animasi masuk untuk seluruh aplikasi: fade + meluncur + membesar dengan pantulan halus.
 * Diputar ulang setiap kali layarnya dibuka lagi (perpindahan halaman).
 *
 *   delay     : jeda (ms), dipakai supaya elemen muncul berurutan
 *   distance  : jarak luncur
 *   from      : 'bottom' | 'right'
 *   scaleFrom : ukuran awal (1 = tanpa efek membesar)
 */
export default function FadeInView({
  children,
  style,
  delay = 0,
  distance = 28,
  duration = 320,
  from = 'bottom',
  scaleFrom = 0.92,
  ...rest
}) {
  const navigation = useContext(NavigationContext);
  const opacity = useRef(new Animated.Value(0)).current;
  const move = useRef(new Animated.Value(0)).current;
  const running = useRef(null);
  const view = useRef(null);
  const { theme } = useTheme();
  const tema = useRef(theme);
  tema.current = theme;

  const play = useCallback(() => {
    running.current?.stop();
    opacity.setValue(0);
    move.setValue(0);
    running.current = Animated.sequence([
      Animated.delay(delay + sisaSplash()),
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.spring(move, {
          toValue: 1,
          friction: 6.5,
          tension: 60,
          useNativeDriver: true,
        }),
      ]),
    ]);
    running.current.start();
  }, [delay, duration, opacity, move]);

  useEffect(() => {
    play();
    const lepas = navigation?.addListener('focus', play);
    return () => {
      lepas?.();
      running.current?.stop();
    };
  }, [navigation, play]);

  // daftarkan diri supaya bisa meleleh saat pindah halaman
  useEffect(() => daftarkanGrid({
    node: () => view.current,
    aktif: () => (navigation ? navigation.isFocused() : false),
    tema: () => tema.current,
    sembunyi: () => { running.current?.stop(); opacity.setValue(0); },
    muncul: play,
  }), [navigation, opacity, play]);

  const geser = move.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  const skala = move.interpolate({ inputRange: [0, 1], outputRange: [scaleFrom, 1] });

  return (
    <Animated.View
      {...rest}
      ref={view}
      collapsable={false}
      style={[
        style,
        {
          opacity,
          transform: [from === 'right' ? { translateX: geser } : { translateY: geser }, { scale: skala }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
