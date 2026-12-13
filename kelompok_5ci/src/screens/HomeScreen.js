import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  View,
  FlatList,
  TouchableOpacity,
  Image,
  useWindowDimensions,
  ActivityIndicator,
  Platform,
  Animated,
} from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { useCart } from '../context/CartContext';
import { supabase } from '../lib/supabase';
import { ambilSemuaProduk } from '../lib/produk';
import { ambilIdTerlaris } from '../lib/penjualan';
import { ambilRekomendasiSlot } from '../lib/rekomendasi';
import GlazedHero, { creamPalette } from '../components/GlazedHero';
import OvenFooter from '../components/OvenFooter';
import MeltView from '../components/MeltView';
import { splashTo } from '../components/SplashTransition';

/* Menu di Home: 6 produk acak (gacha), grid 2 kolom (kiri-kanan) x 3 baris */
const MENU_MAX = 6;
const MENU_COLUMNS = 2;

/* Tarik ke atas di dasar halaman untuk pindah ke Menu (seperti ganti chapter di Webtoon) */
const PULL_THRESHOLD = 80;
const ANDROID_FLICK = 0.35;
const DASAR_TOLERANSI = 4;

/* Warna band Recommended for You (teks pakai coklat tua, kontras 7:1 di atas oranye ini) */
const NEW_ORANGE = '#F59A2B';
const NEW_INK = '#3A1D05';

function acak(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function tokenKonten(produk) {
  const teks = `${produk?.name || produk?.nama || ''} ${produk?.category || produk?.kategori || ''} ${produk?.description || produk?.deskripsi || ''}`
    .toLowerCase();
  return new Set(teks.match(/[a-z0-9]+/g) || []);
}

function kemiripanKonten(a, b) {
  if (!a || !b) return 0;
  let skor = 0;
  const katA = String(a.category || a.kategori || '').toLowerCase();
  const katB = String(b.category || b.kategori || '').toLowerCase();
  if (katA && katB && katA === katB) skor += 2;

  const setA = tokenKonten(a);
  const setB = tokenKonten(b);
  let irisan = 0;
  setA.forEach((tok) => {
    if (tok.length > 2 && setB.has(tok)) irisan += 1;
  });
  return skor + irisan * 0.5;
}

function stokAda(produk) {
  const raw = produk?.stok ?? produk?.stock ?? produk?.jumlah_stok;
  return raw === undefined || raw === null || Number(raw) > 0;
}

/* Susun 6 slot: item acuan riwayat + produk serupa, sering dibeli bersama, dan eksplorasi */
function susunRekomendasiLokal(produkList, riwayatUser, larisIds) {
  const tersedia = (produkList || []).filter(stokAda);
  if (tersedia.length === 0) return [];

  const olehId = new Map(tersedia.map((p) => [String(p.id), p]));
  const riwayatUrut = [...(riwayatUser || [])]
    .filter((r) => olehId.has(String(r.product_id)))
    .sort((a, b) => (Date.parse(b.created_at || '') || 0) - (Date.parse(a.created_at || '') || 0));

  const pernahSentuh = new Set(riwayatUrut.map((r) => String(r.product_id)));
  const refUtama = riwayatUrut.length > 0 ? olehId.get(String(riwayatUrut[0].product_id)) : tersedia[0];

  const terpakai = new Set();
  const hasil = [];

  const dorong = (item, alasan) => {
    if (!item) return;
    const pid = String(item.id);
    if (terpakai.has(pid)) return;
    terpakai.add(pid);
    hasil.push({ ...item, alasan });
  };

  // Sertakan produk referensi utama dari riwayat jika ada
  if (riwayatUrut.length > 0 && refUtama) {
    dorong(refUtama, `Berdasarkan riwayat belanjamu (${refUtama.name}).`);
  }

  // Slot serupa dengan produk referensi utama
  const kandidatSerupa = tersedia
    .filter((p) => String(p.id) !== String(refUtama?.id))
    .map((p) => ({
      item: p,
      sim: kemiripanKonten(refUtama, p) + (larisIds.includes(String(p.id)) ? 0.25 : 0),
    }))
    .sort((a, b) => b.sim - a.sim);

  const targetSerupa = riwayatUrut.length > 0 ? 3 : 4;
  for (let i = 0; i < targetSerupa && i < kandidatSerupa.length; i += 1) {
    const { item } = kandidatSerupa[i];
    const alasan = riwayatUrut.length > 0
      ? `Mirip ${refUtama.name} dari riwayatmu.`
      : `Pilihan populer kategori ${item.category || item.kategori || 'menu'}.`;
    dorong(item, alasan);
  }

  // Slot sering dibeli bersama
  const kandidatBersama =
    larisIds.map((id) => olehId.get(String(id))).filter((p) => p && !terpakai.has(String(p.id)))[0]
    || tersedia.find((p) => !terpakai.has(String(p.id)));

  if (kandidatBersama) {
    dorong(
      kandidatBersama,
      riwayatUrut.length > 0
        ? `Sering dipesan beriringan dengan ${refUtama.name}.`
        : 'Sering dibeli bersama menu favorit.',
    );
  }

  // Slot eksplorasi
  const kandidatEksplorasi =
    tersedia.find((p) => !terpakai.has(String(p.id)) && !pernahSentuh.has(String(p.id)))
    || tersedia.find((p) => !terpakai.has(String(p.id)));

  if (kandidatEksplorasi) {
    dorong(
      kandidatEksplorasi,
      `Eksplorasi menu baru: ${kandidatEksplorasi.name}.`,
    );
  }

  for (const p of tersedia) {
    if (hasil.length >= 6) break;
    dorong(p, 'Cocok untuk melengkapi pesananmu.');
  }

  return hasil.slice(0, 6);
}

/* ----------------------------- Static dummy data ----------------------------- */
const categories = [
  { id: '1', name: 'Bread', icon: 'barley' },
  { id: '2', name: 'Pastries', icon: 'food-croissant' },
  { id: '3', name: 'Cakes', icon: 'cake-variant' },
];

const IMG_CROISSANT = 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?w=1000&q=80';
const IMG_BREAD = 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=1000&q=80';
const IMG_TART = 'https://images.unsplash.com/photo-1519915028121-7d3463d20b13?w=1000&q=80';

const heroSlides = [
  {
    id: 'h1',
    icon: 'flame-outline',
    tag: 'FRESHLY BAKED DAILY',
    title: 'Warm bread, fresh pastries, made with love.',
    image: IMG_BREAD,
  },
  {
    id: 'h2',
    icon: 'time-outline',
    tag: 'OPEN EVERY DAY',
    title: 'Open daily, 07:00 – 21:00. Order ahead for pickup.',
    image: IMG_CROISSANT,
  },
  {
    id: 'h3',
    icon: 'bicycle-outline',
    tag: 'FREE DELIVERY',
    title: 'Free delivery on orders over Rp 100.000.',
    image: IMG_TART,
  },
];

/* ---------------------------- Reusable ProductCard ---------------------------- */
function ProductCard({ image, name, price, reason, badge, style, onAddToCart }) {
  const { theme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  return (
    <View style={[styles.productCard, style]}>
      <View>
        <Image source={{ uri: image }} style={styles.productImage} resizeMode="cover" />
        {badge ? (
          <View style={styles.rankBadge}>
            <Ionicons name="trophy" size={11} color={theme.onPrimary} />
            <Text style={styles.rankText}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.productBody}>
        <Text style={styles.productName} numberOfLines={2}>{name}</Text>
        {reason ? (
          <View style={styles.reasonBox}>
            <Ionicons name="sparkles" size={11} color={theme.primary} />
            <Text style={styles.productReason} numberOfLines={3}>{reason}</Text>
          </View>
        ) : null}
        <View style={styles.priceRow}>
          <Text style={styles.productPrice} numberOfLines={1} adjustsFontSizeToFit>{price}</Text>
          <TouchableOpacity style={styles.addToCartBtn} onPress={onAddToCart} activeOpacity={0.85} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel={`Add ${name} to cart`}>
            <Ionicons name="add" size={22} color={theme.onPrimary} />
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

/* --------------------------------- Home screen -------------------------------- */
export default function HomeScreen({ navigation }) {
  const { theme, isDark, toggleTheme } = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();

  const { addToCart, cartItems } = useCart();
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  const [toast, setToast] = useState(null);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(timer);
  }, [toast]);

  const [produkBaru, setProdukBaru] = useState([]);
  const [memuat, setMemuat] = useState(true);
  const [idTerlaris, setIdTerlaris] = useState([]);
  const [idRekomendasi, setIdRekomendasi] = useState([]);
  const [riwayatUser, setRiwayatUser] = useState([]);

  useFocusEffect(
    useCallback(() => {
      let aktif = true;
      (async () => {
        try {
          const { data: authData } = await supabase.auth.getUser();
          const userId = authData?.user?.id;

          const [data, idLaris, idRek, rowsPenjualan] = await Promise.all([
            ambilSemuaProduk(),
            ambilIdTerlaris(6).catch(() => []),
            ambilRekomendasiSlot(6).catch(() => []),
            userId
              ? supabase
                  .from('penjualan')
                  .select('product_id, created_at')
                  .eq('user_id', userId)
                  .order('created_at', { ascending: false })
                  .limit(50)
                  .then(({ data: rows }) => rows || [])
                  .catch(() => [])
              : Promise.resolve([]),
          ]);
          if (aktif) {
            setProdukBaru(data);
            setIdTerlaris(idLaris);
            setIdRekomendasi(idRek);
            setRiwayatUser(rowsPenjualan);
          }
        } catch (e) {
          // gagal memuat: daftar dibiarkan kosong
        } finally {
          if (aktif) setMemuat(false);
        }
      })();
      return () => { aktif = false; };
    }, []),
  );

  const [idMenu, setIdMenu] = useState([]);
  useEffect(() => {
    if (idMenu.length === 0 && produkBaru.length > 0) {
      setIdMenu(acak(produkBaru.map((p) => String(p.id))).slice(0, MENU_MAX));
    }
  }, [produkBaru, idMenu.length]);

  const menuFade = useRef(new Animated.Value(1)).current;
  const kocokMenu = () => {
    if (produkBaru.length === 0) return;
    Animated.timing(menuFade, { toValue: 0, duration: 140, useNativeDriver: true }).start(() => {
      setIdMenu(acak(produkBaru.map((p) => String(p.id))).slice(0, MENU_MAX));
      Animated.spring(menuFade, { toValue: 1, friction: 7, useNativeDriver: true }).start();
    });
  };

  const menuAcak = useMemo(
    () => idMenu
      .map((id) => produkBaru.find((p) => String(p.id) === id))
      .filter(Boolean),
    [idMenu, produkBaru],
  );

  const bestSellers = useMemo(
    () => idTerlaris
      .map((id) => produkBaru.find((p) => String(p.id) === id))
      .filter(Boolean),
    [idTerlaris, produkBaru],
  );

  const rekomendasi = useMemo(() => {
    if (produkBaru.length === 0) return [];
    const lokal = susunRekomendasiLokal(produkBaru, riwayatUser, idTerlaris);
    if (lokal.length > 0) return lokal;
    return idRekomendasi
      .map(({ id, alasan }) => {
        const produk = produkBaru.find((p) => String(p.id) === id);
        return produk ? { ...produk, alasan } : null;
      })
      .filter(Boolean);
  }, [produkBaru, riwayatUser, idTerlaris, idRekomendasi]);

  const handleAdd = (item) => {
    addToCart(item);
    setToast(`${item.name} added to cart`);
  };

  const jam = new Date().getHours();
  const sapaan = `Selamat ${jam < 11 ? 'pagi' : jam < 15 ? 'siang' : jam < 18 ? 'sore' : 'malam'}`;

  const H_PADDING = 20;
  const MENU_GAP = 14;
  const menuCardWidth = (width - H_PADDING * 2 - MENU_GAP * (MENU_COLUMNS - 1)) / MENU_COLUMNS;

  const newArrivalsData = useMemo(() => {
    const waktu = (p) => Date.parse(p.createdAt || p.created_at || '') || 0;
    return [...produkBaru].sort((a, b) => waktu(b) - waktu(a)).slice(0, 6);
  }, [produkBaru]);

  const [pullState, setPullState] = useState('idle');
  const pullRef = useRef('idle');
  const mulaiDiDasar = useRef(false);
  const sudahPindah = useRef(false);

  const setPull = useCallback((next) => {
    if (pullRef.current !== next) {
      pullRef.current = next;
      setPullState(next);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      sudahPindah.current = false;
      setPull('idle');
      return undefined;
    }, [setPull]),
  );

  const bukaMenu = useCallback(() => {
    if (sudahPindah.current) return;
    sudahPindah.current = true;
    setPull('idle');
    if (!splashTo('MENU', () => navigation.navigate('Menu'))) sudahPindah.current = false;
  }, [navigation, setPull]);

  const jarakDariDasar = (e) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    return contentOffset.y + layoutMeasurement.height - contentSize.height;
  };

  const handleScroll = (e) => {
    const d = jarakDariDasar(e);
    if (Platform.OS !== 'ios') {
      if (d < -DASAR_TOLERANSI) setPull('idle');
      return;
    }
    if (d > PULL_THRESHOLD) setPull('ready');
    else if (d > 8) setPull('pulling');
    else setPull('idle');
  };

  const handleBeginDrag = (e) => {
    mulaiDiDasar.current = jarakDariDasar(e) >= -DASAR_TOLERANSI;
    if (Platform.OS !== 'ios' && mulaiDiDasar.current) setPull('pulling');
  };

  const handleEndDrag = (e) => {
    const d = jarakDariDasar(e);
    if (Platform.OS === 'ios') {
      if (d > PULL_THRESHOLD) bukaMenu();
      else setPull('idle');
      return;
    }
    const vy = e.nativeEvent.velocity?.y ?? 0;
    if (mulaiDiDasar.current && d >= -DASAR_TOLERANSI && vy > ANDROID_FLICK) bukaMenu();
    else setPull('idle');
  };

  const renderHeader = () => (
    <View>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', top: -800, left: 0, right: 0, height: 800, backgroundColor: creamPalette(isDark).base }}
      />
      <GlazedHero
        width={width}
        slides={heroSlides}
        sapaan={sapaan}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        cartCount={cartCount}
        onOpenCart={() => navigation.navigate('Cart')}
      />

      <View style={styles.categoryContainer}>
        {categories.map((cat) => (
          <MeltView key={cat.id} style={styles.categoryMelt}>
          <TouchableOpacity
            style={styles.categoryCard}
            activeOpacity={0.8}
            onPress={() => splashTo('MENU', () => navigation.navigate('Menu', { kategori: cat.name, nonce: Date.now() }))}
            accessibilityRole="button"
            accessibilityLabel={`Lihat kategori ${cat.name}`}
          >
            <View style={styles.categoryIconCircle}>
              <MaterialCommunityIcons name={cat.icon} size={26} color={theme.primary} />
            </View>
            <Text style={styles.categoryText}>{cat.name}</Text>
          </TouchableOpacity>
          </MeltView>
        ))}
      </View>

      <Text style={[styles.sectionTitle, styles.sectionSpacing]}>Best Sellers</Text>
      {bestSellers.length > 0 ? (
        <FlatList
          data={bestSellers}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalList}
          ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              activeOpacity={0.9}
              style={{ width: 180 }}
              onPress={() => navigation.navigate('ProductDetail', { item })}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.price}. Lihat detail`}
            >
              <MeltView>
                <ProductCard
                  image={item.image}
                  name={item.name}
                  price={item.price}
                  badge={`#${index + 1}`}
                  onAddToCart={() => handleAdd(item)}
                  style={{ width: '100%' }}
                />
              </MeltView>
            </TouchableOpacity>
          )}
        />
      ) : (
        <Text style={styles.emptyText}>
          {memuat ? 'Memuat…' : 'Belum ada data penjualan.'}
        </Text>
      )}

      {rekomendasi.length > 0 && (
        <View style={styles.newBand}>
          <View style={styles.newCircleBig} pointerEvents="none" />
          <View style={styles.newCircleSmall} pointerEvents="none" />
          <View style={styles.newCircleDot} pointerEvents="none" />

          <View style={styles.newBandHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.newBadge}>
                <Ionicons name="sparkles" size={12} color={NEW_INK} />
                <Text style={styles.newBadgeText}>KHUSUS UNTUKMU</Text>
              </View>
              <Text style={styles.newBandTitle}>Recommended for You</Text>
              <Text style={styles.newBandSubtitle}>Dipilih dari seleramu dan riwayat belanjamu.</Text>
            </View>
          </View>

          <FlatList
            data={rekomendasi}
            keyExtractor={(item) => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalList}
            ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
            renderItem={({ item }) => (
              <TouchableOpacity
                activeOpacity={0.9}
                style={{ width: 180 }}
                onPress={() => navigation.navigate('ProductDetail', { item })}
                accessibilityRole="button"
                accessibilityLabel={`${item.name}, ${item.price}. Rekomendasi untukmu. ${item.alasan || ''} Lihat detail`}
              >
                <MeltView>
                  <ProductCard
                    image={item.image}
                    name={item.name}
                    price={item.price}
                    reason={item.alasan}
                    onAddToCart={() => handleAdd(item)}
                    style={{ width: '100%' }}
                  />
                </MeltView>
              </TouchableOpacity>
            )}
          />
        </View>
      )}

      <View style={[styles.sectionHeader, styles.sectionSpacing]}>
        <Text style={styles.sectionTitle}>New Arrivals</Text>
        <TouchableOpacity
          style={styles.viewAllBtn}
          onPress={() => navigation.navigate('NewArrivals', { items: produkBaru })}
          accessibilityRole="button"
          accessibilityLabel="Lihat semua produk baru"
        >
          <Text style={styles.viewAllText}>View all</Text>
          <Ionicons name="arrow-forward" size={14} color={theme.primary} />
        </TouchableOpacity>
      </View>

      {newArrivalsData.length > 0 ? (
        <FlatList
          data={newArrivalsData}
          keyExtractor={(item) => item.id}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalList}
          ItemSeparatorComponent={() => <View style={{ width: 14 }} />}
          renderItem={({ item }) => (
            <TouchableOpacity
              activeOpacity={0.9}
              style={{ width: 180 }}
              onPress={() => navigation.navigate('ProductDetail', { item })}
              accessibilityRole="button"
              accessibilityLabel={`${item.name}, ${item.price}. Produk baru. Lihat detail`}
            >
              <MeltView>
                <ProductCard
                  image={item.image}
                  name={item.name}
                  price={item.price}
                  onAddToCart={() => handleAdd(item)}
                  style={{ width: '100%' }}
                />
              </MeltView>
            </TouchableOpacity>
          )}
        />
      ) : memuat ? (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 16 }} />
      ) : (
        <Text style={styles.emptyText}>Belum ada produk baru.</Text>
      )}

      <View style={[styles.sectionHeader, styles.sectionSpacing]}>
        <Text style={styles.sectionTitle}>Menu</Text>
        <View style={styles.menuActions}>
          <TouchableOpacity
            style={styles.shuffleBtn}
            onPress={kocokMenu}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Acak ulang menu pilihan"
          >
            <Ionicons name="shuffle" size={15} color={theme.primary} />
            <Text style={styles.shuffleText}>Acak</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.viewAllBtn}
            onPress={() => splashTo('MENU', () => navigation.navigate('Menu'))}
          >
            <Text style={styles.viewAllText}>View all</Text>
            <Ionicons name="arrow-forward" size={14} color={theme.primary} />
          </TouchableOpacity>
        </View>
      </View>

      {menuAcak.length > 0 ? (
        <Animated.View
          style={[
            styles.menuGrid,
            {
              opacity: menuFade,
              transform: [{ translateY: menuFade.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
            },
          ]}
        >
          {[0, 1].map((col) => (
            <View key={col} style={{ width: menuCardWidth, gap: MENU_GAP, marginTop: col === 1 ? 26 : 0 }}>
              {menuAcak
                .filter((_, i) => i % MENU_COLUMNS === col)
                .map((item) => (
                  <TouchableOpacity
                    key={item.id}
                    activeOpacity={0.9}
                    onPress={() => navigation.navigate('ProductDetail', { item })}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.name}, ${item.price}. Lihat detail`}
                  >
                    <MeltView>
                      <ProductCard
                        image={item.image}
                        name={item.name}
                        price={item.price}
                        onAddToCart={() => handleAdd(item)}
                        style={{ width: '100%' }}
                      />
                    </MeltView>
                  </TouchableOpacity>
                ))}
            </View>
          ))}
        </Animated.View>
      ) : memuat ? (
        <ActivityIndicator size="small" color={theme.primary} style={{ marginVertical: 16 }} />
      ) : (
        <Text style={styles.emptyText}>Belum ada produk.</Text>
      )}

      <OvenFooter isDark={isDark} onOpenMenu={() => splashTo('MENU', () => navigation.navigate('Menu'))} />
    </View>
  );

  return (
    <SafeAreaView style={styles.safeArea} edges={[]}>
      {isFocused && <StatusBar style="dark" />}
      <FlatList
        data={[]}
        keyExtractor={(_, idx) => String(idx)}
        renderItem={null}
        ListHeaderComponent={renderHeader}
        onScroll={handleScroll}
        onScrollBeginDrag={handleBeginDrag}
        onScrollEndDrag={handleEndDrag}
        scrollEventThrottle={16}
        bounces
        alwaysBounceVertical
        overScrollMode="always"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 0 }}
      />

      {pullState !== 'idle' && (
        <View style={[styles.pullPill, { bottom: 90 + insets.bottom }]} pointerEvents="none">
          <Ionicons name={pullState === 'ready' ? 'arrow-up-circle' : 'chevron-up'} size={20} color={theme.primary} />
          <Text style={styles.pullText}>
            {pullState === 'ready' ? 'Lepaskan untuk membuka Menu' : 'Tarik ke atas untuk ke Menu'}
          </Text>
        </View>
      )}

      {toast && (
        <View style={[styles.toast, { bottom: 90 + insets.bottom }]} pointerEvents="none">
          <Ionicons name="checkmark-circle" size={18} color={theme.onPrimary} />
          <Text style={styles.toastText} numberOfLines={1}>{toast}</Text>
        </View>
      )}

      <View style={[styles.bottomNav, { height: 70 + insets.bottom, paddingBottom: insets.bottom + 8 }]}>
        <TouchableOpacity
          style={styles.navItem}
          onPress={() => splashTo('MENU', () => navigation.navigate('Menu'))}
        >
          <Ionicons name="bag-outline" size={24} color={theme.navInactive} />
          <Text style={styles.navLabel}>Menu</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.floatingHomeBtn} activeOpacity={0.9}>
          <Ionicons name="home" size={26} color={theme.onPrimary} />
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => splashTo('PROFIL', () => navigation.navigate('Profile'))}>
          <Ionicons name="person-outline" size={24} color={theme.navInactive} />
          <Text style={styles.navLabel}>Profile</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

/* ----------------------------------- Styles ----------------------------------- */
const createStyles = (t) =>
  StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: t.background },
    emptyText: { textAlign: 'center', color: t.textMuted, marginVertical: 16 },

    toast: {
      position: 'absolute',
      alignSelf: 'center',
      maxWidth: '80%',
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 20,
      backgroundColor: t.primary,
      elevation: 6,
    },
    toastText: { color: t.onPrimary, fontSize: 13, fontWeight: '600', flexShrink: 1 },

    categoryContainer: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      gap: 12,
      marginTop: 18,
    },
    categoryMelt: { flex: 1 },
    categoryCard: { flexGrow: 1, flexDirection: 'column', alignItems: 'center', paddingVertical: 12, borderRadius: 18, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border },
    categoryIconCircle: { width: 46, height: 46, borderRadius: 16, backgroundColor: t.iconCircle, justifyContent: 'center', alignItems: 'center', marginBottom: 6 },
    categoryText: { fontSize: 13, fontWeight: '700', color: t.text },

    sectionSpacing: { marginTop: 24, marginBottom: 14, paddingHorizontal: 20 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionTitle: { fontSize: 22, fontWeight: 'bold', color: t.text },
    viewAllBtn: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    viewAllText: { color: t.primary, fontWeight: '600', fontSize: 13 },

    newBand: {
      marginTop: 28,
      paddingTop: 22,
      paddingBottom: 22,
      backgroundColor: NEW_ORANGE,
      overflow: 'hidden',
      borderTopLeftRadius: 32,
      borderBottomRightRadius: 32,
    },
    newCircleBig: {
      position: 'absolute',
      top: -70,
      right: -50,
      width: 190,
      height: 190,
      borderRadius: 95,
      backgroundColor: 'rgba(255,255,255,0.22)',
    },
    newCircleSmall: {
      position: 'absolute',
      bottom: -40,
      left: -30,
      width: 120,
      height: 120,
      borderRadius: 60,
      backgroundColor: 'rgba(58,29,5,0.07)',
    },
    newCircleDot: {
      position: 'absolute',
      top: 70,
      right: 96,
      width: 14,
      height: 14,
      borderRadius: 7,
      backgroundColor: 'rgba(255,255,255,0.5)',
    },
    newBandHeader: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingHorizontal: 20,
      marginBottom: 16,
    },
    newBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      backgroundColor: 'rgba(255,255,255,0.55)',
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      marginBottom: 8,
    },
    newBadgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.8, color: NEW_INK },
    newBandTitle: { fontSize: 24, fontWeight: '800', color: NEW_INK },
    newBandSubtitle: { fontSize: 13, color: NEW_INK, marginTop: 2, opacity: 0.85 },

    pullPill: { position: 'absolute', alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border, elevation: 6 },
    pullText: { fontSize: 13, fontWeight: '700', color: t.text },

    menuGrid: {
      flexDirection: 'row',
      paddingHorizontal: 20,
      gap: 14,
    },
    menuActions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    shuffleBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border },
    shuffleText: { fontSize: 12, fontWeight: '700', color: t.text },

    horizontalList: { paddingHorizontal: 20, paddingBottom: 6 },

    productCard: { backgroundColor: t.card, borderRadius: 20, elevation: 3, shadowColor: t.shadow, shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.12, shadowRadius: 6 },
    productImage: { width: '100%', height: 128, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    productBody: { padding: 12, gap: 8 },
    productName: { fontSize: 14, fontWeight: '700', color: t.text, minHeight: 38 },
    priceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    productPrice: { flex: 1, fontSize: 15, fontWeight: '800', color: t.primary },
    reasonBox: { flexDirection: 'row', gap: 5, padding: 8, borderRadius: 10, backgroundColor: t.background, minHeight: 61 },
    productReason: { flex: 1, fontSize: 11, lineHeight: 15, color: t.textMuted },
    addToCartBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' },
    rankBadge: { position: 'absolute', top: 8, left: 8, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: t.primary },
    rankText: { color: t.onPrimary, fontSize: 11, fontWeight: '800' },

    bottomNav: {
      position: 'absolute',
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: t.surface,
      flexDirection: 'row',
      justifyContent: 'space-around',
      alignItems: 'center',
      borderTopWidth: 1,
      borderTopColor: t.navBorder,
    },
    navItem: { alignItems: 'center', minWidth: 60 },
    navLabel: { fontSize: 11, color: t.navInactive, marginTop: 2 },
    floatingHomeBtn: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: t.primary,
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: -30,
      elevation: 8,
      shadowColor: t.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.4,
      shadowRadius: 6,
    },
  });