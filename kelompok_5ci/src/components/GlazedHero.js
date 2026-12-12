import React, { useRef, useState } from 'react';
import {
  FlatList,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import MeltEdge, { creamPalette } from './MeltEdge';

export { creamPalette };

/*
 * GlazedHero
 * Header + carousel jadi satu: foto roti full-bleed, ditutup krim yang meleleh
 * (tepi bergelombang + tetesan organik, lihat MeltEdge).
 * Geser kiri-kanan = ganti foto roti, krimnya tetap di atas.
 */

const INK = '#3A1D05';
const BODY_H = 252; // tinggi area foto di bawah lapisan krim

/* k = titik gelombang tempat tetesan menggantung; L = panjang total sampai ujung */
const HERO_DRIPS = [
  { k: 1, tw: 92, sw: 26, r: 16, L: 62, delay: 350 },
  { k: 3, tw: 132, sw: 40, r: 22, L: 96, delay: 0, drop: true, gap: 2600 },
  { k: 5, tw: 82, sw: 22, r: 14, L: 48, delay: 500 },
  { k: 7, tw: 106, sw: 32, r: 19, L: 82, delay: 200, drop: true, gap: 3600 },
  { k: 9, tw: 78, sw: 20, r: 13, L: 64, delay: 420 },
];

export default function GlazedHero({
  width,
  slides,
  sapaan,
  isDark,
  onToggleTheme,
  cartCount,
  onOpenCart,
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const palette = creamPalette(isDark);

  const capH = insets.top + 76; // tinggi lapisan krim (termasuk area status bar)
  const heroH = capH + BODY_H;

  const listRef = useRef(null);
  const [active, setActive] = useState(0);

  const handleScroll = (e) => {
    const index = Math.round(e.nativeEvent.contentOffset.x / width);
    if (index !== active && index >= 0 && index < slides.length) setActive(index);
  };

  return (
    <View style={[styles.hero, { width, height: heroH }]}>
      {/* Foto roti (geser untuk ganti) */}
      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        renderItem={({ item }) => (
          <View style={{ width, height: heroH, justifyContent: 'flex-end', padding: 20, paddingBottom: 38 }}>
            <Image source={{ uri: item.image }} style={StyleSheet.absoluteFill} resizeMode="cover" />
            <View
              style={[
                StyleSheet.absoluteFill,
                { backgroundColor: isDark ? 'rgba(20,10,3,0.42)' : 'rgba(30,15,5,0.26)' },
              ]}
            />
            <View style={[styles.shadeBand, { height: '62%' }]} />
            <View style={[styles.shadeBand, { height: '44%' }]} />
            <View style={[styles.shadeBand, { height: '28%' }]} />
            <View style={[styles.tagRow, { backgroundColor: theme.primary }]}>
              <Ionicons name={item.icon} size={12} color={theme.onPrimary} />
              <Text style={[styles.tagText, { color: theme.onPrimary }]}>{item.tag}</Text>
            </View>
            <Text style={styles.slideTitle}>{item.title}</Text>
          </View>
        )}
      />

      {/* Lapisan krim: tidak menangkap sentuhan kecuali tombol, jadi tetap bisa digeser */}
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <MeltEdge width={width} baseY={capH} drips={HERO_DRIPS} palette={palette} play idPrefix="hero" />

        {/* Isi header, di atas krim */}
        <View style={[styles.headerRow, { top: 0, height: capH, paddingTop: insets.top + 8 }]} pointerEvents="box-none">
          <View style={styles.brand}>
            <MaterialCommunityIcons name="food-croissant" size={30} color="#8A3B07" />
            <View>
              <Text style={styles.greeting}>{sapaan}</Text>
              <Text style={styles.brandTitle}>Dapur Chikara</Text>
            </View>
          </View>
          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.iconBtn, { borderColor: 'rgba(58,29,5,0.15)' }]}
              onPress={onToggleTheme}
              accessibilityRole="button"
              accessibilityLabel={isDark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}
            >
              <Ionicons name={isDark ? 'sunny-outline' : 'moon-outline'} size={22} color={INK} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, { borderColor: 'rgba(58,29,5,0.15)' }]}
              onPress={onOpenCart}
              accessibilityRole="button"
              accessibilityLabel={`Open cart, ${cartCount} items`}
            >
              <Ionicons name="bag-handle-outline" size={24} color={INK} />
              {cartCount > 0 && (
                <View style={[styles.badge, { backgroundColor: theme.primary, borderColor: palette.base }]}>
                  <Text style={[styles.badgeText, { color: theme.onPrimary }]}>
                    {cartCount > 99 ? '99+' : cartCount}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Penanda slide */}
        <View style={styles.dots} pointerEvents="box-none">
          {slides.map((slide, i) => (
            <TouchableOpacity
              key={slide.id}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
              onPress={() => listRef.current?.scrollToIndex({ index: i, animated: true })}
              accessibilityRole="button"
              accessibilityLabel={`Slide ${i + 1}`}
            >
              <View style={[styles.dot, i === active && styles.dotActive]} />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: {
    overflow: 'hidden',
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    backgroundColor: '#3A1D05',
  },
  shadeBand: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(25,12,4,0.16)' },

  tagRow: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.5 },
  slideTitle: { fontSize: 21, fontWeight: '800', color: '#FFFFFF', lineHeight: 27, maxWidth: '90%' },

  headerRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  greeting: { fontSize: 12, color: 'rgba(58,29,5,0.7)' },
  brandTitle: { fontSize: 21, fontWeight: '900', letterSpacing: -0.3, color: INK },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 9, fontWeight: '700' },

  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 14,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotActive: { width: 22, backgroundColor: '#FFFFFF' },
});
