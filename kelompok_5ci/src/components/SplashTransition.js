import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';

import burst1 from './splash/burst1.png';
import burst2 from './splash/burst2.png';
import burst3 from './splash/burst3.png';
import sea from './splash/sea.png';
import light from './splash/light.png';
import bubbles from './splash/bubbles.png';
import edge from './splash/edge.png';

/* Urutan waktu (ms). Mau lebih cepat / lambat? Ubah SPEED (0.8 = lebih cepat). */
const SPEED = 1;
const COVER = 520;   // layar sudah tertutup penuh, saatnya pindah halaman
const REVEAL = 1250; // tirai air mulai tersingkap
const TOTAL = 1650;

let buka = null;
let tersingkapPada = 0;

/* Panggil ini sebagai pengganti navigation.navigate langsung */
export function splashTo(judul, pindah) {
  if (buka) buka(judul, pindah);
  else pindah(); // <SplashHost /> belum dipasang: pindah biasa
}

/* Dipakai FadeInView supaya animasi isi halaman baru mulai saat tirai tersingkap */
export const sisaSplash = () => Math.max(0, tersingkapPada - Date.now());

/* Pasang SATU kali di App.js, setelah NavigationContainer */
export default function SplashHost() {
  const { width: W, height: H } = useWindowDimensions();
  const t = useRef(new Animated.Value(0)).current;
  const [aksi, setAksi] = useState(null);
  const sibuk = useRef(false);

  useEffect(() => {
    buka = (judul, pindah) => {
      if (sibuk.current) return;
      sibuk.current = true;
      tersingkapPada = Date.now() + REVEAL * SPEED;
      setAksi({ judul, pindah });
    };
    return () => { buka = null; };
  }, []);

  useEffect(() => {
    if (!aksi) return undefined;
    t.setValue(0);
    Animated.timing(t, { toValue: TOTAL, duration: TOTAL * SPEED, easing: Easing.linear, useNativeDriver: true })
      .start(({ finished }) => {
        if (!finished) return;
        t.setValue(0);
        sibuk.current = false;
        setAksi(null);
      });
    const timer = setTimeout(aksi.pindah, COVER * SPEED);
    return () => clearTimeout(timer);
  }, [aksi, t]);

  // ubah "pada waktu x nilainya y" menjadi animasi
  const at = (waktu, nilai) => t.interpolate({ inputRange: waktu, outputRange: nilai, extrapolate: 'clamp' });
  const frame = (mulai, akhir) => at([mulai - 1, mulai, akhir, akhir + 1], [0, 1, 1, 0]);
  const tinggiTepi = (W * 200) / 720;
  const ikon = Math.min(W * 0.85, 420);

  return (
    <View style={styles.host} pointerEvents={aksi ? 'auto' : 'none'}>
      <Animated.View
        style={{
          width: W,
          height: H,
          opacity: at([0, 1], [0, 1]),
          transform: [{ translateY: at([REVEAL, REVEAL + 90, TOTAL], [0, H * 0.04, -(H + tinggiTepi)]) }],
        }}
      >
        {/* 1. kilat putih */}
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#FDFEFF', opacity: at([0, 110], [0, 1]) }]} />

        {/* 2. cipratan, 3 frame */}
        {[[burst1, 110, 230, 0.75, 1], [burst2, 231, 360, 0.95, 1.15], [burst3, 361, 540, 1.05, 1.7]].map(
          ([gambar, mulai, akhir, dari, ke]) => (
            <Animated.Image
              key={mulai}
              source={gambar}
              fadeDuration={0}
              resizeMode="cover"
              style={[styles.full, { width: W, height: H, opacity: frame(mulai, akhir), transform: [{ scale: at([mulai, akhir], [dari, ke]) }] }]}
            />
          ),
        )}

        {/* 3. bawah laut */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: at([380, 540], [0, 1]), overflow: 'hidden' }]}>
          <Image source={sea} fadeDuration={0} resizeMode="stretch" style={[styles.full, { width: W, height: H }]} />
          <Animated.Image
            source={light}
            fadeDuration={0}
            style={[styles.full, { width: W, height: (W * 420) / 720, transform: [{ translateX: at([400, TOTAL], [40, -30]) }, { scale: 1.25 }] }]}
          />

          {/* croissant nyemplung terbalik */}
          <Animated.View
            style={{
              position: 'absolute',
              left: -ikon * 0.14,
              top: H * 0.24,
              transform: [
                { translateY: at([400, 640, 800, TOTAL], [-H * 0.7, H * 0.04, 0, H * 0.09]) },
                { rotate: at([400, 700, TOTAL], ['80deg', '195deg', '222deg']) },
              ],
            }}
          >
            <MaterialCommunityIcons name="food-croissant" size={ikon} color="#00E5FF" style={{ position: 'absolute', left: -14, top: 12 }} />
            <MaterialCommunityIcons name="food-croissant" size={ikon} color="#FFFFFF" />
          </Animated.View>

          <Animated.Image
            source={bubbles}
            fadeDuration={0}
            resizeMode="cover"
            style={[styles.full, { width: W, height: H * 1.6, transform: [{ translateY: at([380, TOTAL], [H * 0.25, -H * 0.55]) }] }]}
          />

          {/* sisa buih yang tersedot ke atas */}
          <Animated.Image
            source={burst3}
            fadeDuration={0}
            resizeMode="cover"
            style={[styles.full, { width: W, height: H, opacity: at([520, 880], [0.75, 0]), transform: [{ translateY: at([520, 880], [0, -H * 0.6]) }, { scaleX: at([520, 880], [1.3, 0.5]) }] }]}
          />

          {/* judul halaman tujuan, menghantam dari kanan */}
          <Animated.View
            style={[
              styles.judulWrap,
              {
                top: H * 0.66,
                opacity: at([620, 660], [0, 1]),
                transform: [{ translateX: at([620, 760, 840, TOTAL], [W, -18, 0, -26]) }, { rotate: '-10deg' }],
              },
            ]}
          >
            <Animated.Text numberOfLines={1} style={[styles.judul, styles.bayangan, { fontSize: W * 0.21 }]}>{aksi?.judul}</Animated.Text>
            <Animated.Text numberOfLines={1} style={[styles.judul, { fontSize: W * 0.21 }]}>{aksi?.judul}</Animated.Text>
          </Animated.View>
        </Animated.View>

        {/* tepi ombak di bawah tirai */}
        <Animated.Image
          source={edge}
          fadeDuration={0}
          resizeMode="stretch"
          style={{ position: 'absolute', top: H - 2, left: 0, width: W, height: tinggiTepi, opacity: at([REVEAL - 20, REVEAL], [0, 1]) }}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { ...StyleSheet.absoluteFillObject, zIndex: 999, elevation: 999, overflow: 'hidden' },
  full: { position: 'absolute', top: 0, left: 0 },
  judulWrap: { position: 'absolute', right: 8, left: 0, alignItems: 'flex-end' },
  judul: { color: '#FFFFFF', fontWeight: '900', fontStyle: 'italic', letterSpacing: -2, paddingHorizontal: 14 },
  bayangan: { position: 'absolute', color: '#00E5FF', top: 7, right: -7 },
});
