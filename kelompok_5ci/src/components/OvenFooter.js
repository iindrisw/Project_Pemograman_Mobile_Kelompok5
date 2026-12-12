import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import MeltEdge, { creamPalette } from './MeltEdge';

/*
 * OvenFooter
 * Penutup halaman Home. Warna latar halaman (yang sama dengan area Menu di atasnya)
 * meleleh turun ke panel coklat, jadi footer terasa menyambung dari Menu.
 * Tetesan baru turun saat footer hampir terlihat (prop `play`).
 * Satu gerakan lain: uap panas naik pelan dari croissant.
 */

const INK = '#3A1D05';
const FOOTER_DEPTHS = [8, 22, 9, 28, 10, 22, 8, 26, 10, 22, 8];
const FOOTER_DRIPS = [
  { k: 1, tw: 84, sw: 24, r: 15, L: 44, delay: 0 },
  { k: 3, tw: 120, sw: 36, r: 20, L: 82, delay: 150, drop: true, gap: 2800 },
  { k: 5, tw: 76, sw: 20, r: 13, L: 38, delay: 300 },
  { k: 7, tw: 98, sw: 28, r: 17, L: 64, delay: 100, drop: true, gap: 3700 },
  { k: 9, tw: 72, sw: 18, r: 12, L: 48, delay: 250 },
];

function Steam({ color, active }) {
  const vals = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!active) return undefined;
    const loops = vals.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 520),
          Animated.timing(v, { toValue: 1, duration: 1900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, vals]);

  if (!active) return <View style={styles.steam} />;

  return (
    <View style={styles.steam} pointerEvents="none">
      {vals.map((v, i) => (
        <Animated.View
          key={i}
          style={{
            width: 6,
            height: 26,
            borderRadius: 3,
            marginHorizontal: 5,
            marginBottom: i === 1 ? 6 : 0,
            backgroundColor: color,
            opacity: v.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.55, 0.2, 0] }),
            transform: [
              { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, -26] }) },
              { scaleY: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.25] }) },
            ],
          }}
        />
      ))}
    </View>
  );
}

export default function OvenFooter({ isDark, onOpenMenu, play = true }) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const cream = creamPalette(isDark);
  const panel = isDark ? '#24120A' : '#3A1D05';
  const [reduceMotion, setReduceMotion] = useState(false);

  // Cairan footer memakai warna latar halaman supaya menyambung mulus dengan area Menu
  const melt = {
    base: theme.background,
    deep: theme.background,
    shadow: 'rgba(0,0,0,0.32)',
    gloss: isDark ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.7)',
  };

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((on) => {
      if (mounted) setReduceMotion(on);
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <View style={{ marginTop: 28 }}>
      {/* Menutup celah saat halaman ditarik melewati ujung bawah di iOS */}
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: -800, height: 800, backgroundColor: panel }}
      />

      <View style={[styles.panel, { backgroundColor: panel, paddingBottom: 70 + insets.bottom + 28 }]}>
        <MeltEdge
          width={width}
          baseY={0}
          depths={FOOTER_DEPTHS}
          drips={FOOTER_DRIPS}
          palette={melt}
          play={play}
          rim={false}
          idPrefix="foot"
        />

        <View style={styles.content}>
          <View style={styles.textCol}>
            <Text style={[styles.title, { color: cream.base }]}>Masih lapar?</Text>
            <Text style={styles.sub}>Masih banyak roti dan kue yang baru keluar oven.</Text>
            <TouchableOpacity
              style={[styles.cta, { backgroundColor: cream.base }]}
              onPress={onOpenMenu}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Lihat semua menu"
            >
              <Text style={styles.ctaText}>Lihat semua menu</Text>
              <Ionicons name="arrow-forward" size={16} color={INK} />
            </TouchableOpacity>
          </View>

          <View style={styles.iconCol}>
            <Steam color={cream.base} active={!reduceMotion} />
            <MaterialCommunityIcons name="food-croissant" size={80} color={cream.base} />
          </View>
        </View>

        <View style={styles.hint}>
          <Ionicons name="chevron-up" size={14} color="rgba(255,244,222,0.65)" />
          <Text style={styles.hintText}>Atau tarik halaman ini ke atas</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { paddingTop: 108, paddingHorizontal: 24 },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  textCol: { flex: 1, paddingRight: 12 },
  title: { fontSize: 28, fontWeight: '900', letterSpacing: -0.4 },
  sub: { fontSize: 14, lineHeight: 20, marginTop: 6, color: 'rgba(255,244,222,0.78)' },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  ctaText: { fontSize: 14, fontWeight: '800', color: INK },
  iconCol: { alignItems: 'center', justifyContent: 'flex-end' },
  steam: { height: 40, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 22 },
  hintText: { fontSize: 12, color: 'rgba(255,244,222,0.65)' },
});
