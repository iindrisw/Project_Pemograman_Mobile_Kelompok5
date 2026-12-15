import React, { useContext, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useTheme } from '../theme/ThemeContext';
import { daftarkanGrid } from './SplashTransition';

/*
 * Pembungkus tanpa efek apa pun selain satu hal: isinya ikut meleleh jadi madu
 * saat pindah halaman lewat splashTo(). Tampilan dan animasi masuk layar tidak berubah.
 *
 *   <MeltView style={...}> kartu </MeltView>
 *
 * Taruh di LUAR elemen yang punya background / bayangan (kartu), supaya seluruh
 * kartu ikut hilang saat berubah jadi madu.
 */
export default function MeltView({ children, style, ...rest }) {
  const navigation = useContext(NavigationContext);
  const [hilang, setHilang] = useState(false);
  const view = useRef(null);
  const { theme } = useTheme();
  const tema = useRef(theme);
  tema.current = theme;

  useEffect(() => daftarkanGrid({
    node: () => view.current,
    aktif: () => (navigation ? navigation.isFocused() : false),
    tema: () => tema.current,
    sembunyi: () => setHilang(true),
    muncul: () => setHilang(false),
  }), [navigation]);

  // layar ini dibuka lagi (mis. tombol back): kartu harus terlihat normal
  useEffect(() => {
    const lepas = navigation?.addListener('focus', () => setHilang(false));
    return () => lepas?.();
  }, [navigation]);

  return (
    <View {...rest} ref={view} collapsable={false} style={hilang ? [style, HILANG] : style}>
      {children}
    </View>
  );
}

const HILANG = { opacity: 0 };
