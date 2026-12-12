import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { supabase } from '../lib/supabase';
import { ambilSemuaProduk } from '../lib/produk';

const TIPE = { serupa: 'Produk serupa', co_purchase: 'Sering dibeli bersama', fallback: 'Fallback', eksplorasi: 'Eksplorasi' };
const GRUP = [['taste', 'Rasa'], ['texture', 'Tekstur'], ['ingredient', 'Bahan']];
const ALUR = [
  ['Riwayat pembelian dan keranjang', 'Data'],
  ['Profil preferensi pengguna', 'Content-Based'],
  ['Fitur produk: TF-IDF, kategori, tag', 'Content-Based'],
  ['Ranking hybrid (content-based saja bila data belum cukup)', 'BPR + Content-Based'],
  ['Kemiripan antarproduk dan pembelian bersama', 'Lapisan slot'],
  ['Enam slot: 4 serupa, 1 dibeli bersama, 1 eksplorasi', 'Lapisan slot'],
  ['Saring stok dan ambang 0,35; slot kosong diisi fallback', 'Aturan'],
  ['Hasil disimpan untuk ditampilkan ke pengguna', 'Database'],
];

async function panggil(body) {
  const { data, error } = await supabase.functions.invoke('rekomendasi-admin', { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error.message);
  }
  return data;
}

export default function AdminDashboardScreen({ navigation }) {
  const { theme } = useTheme();
  const s = useMemo(() => buat(theme), [theme]);
  const [tab, setTab] = useState('Ringkasan');
  const [info, setInfo] = useState(null);
  const [produk, setProduk] = useState({});
  const [user, setUser] = useState(null);
  const [detail, setDetail] = useState(null);
  const [galat, setGalat] = useState(null);

  const muat = useCallback(() => {
    setGalat(null);
    panggil({}).then(setInfo).catch((e) => setGalat(e.message));
    ambilSemuaProduk()
      .then((list) => setProduk(Object.fromEntries(list.map((p) => [String(p.id), p]))))
      .catch(() => {});
  }, []);
  useEffect(muat, [muat]);

  useEffect(() => {
    let aktif = true;
    setDetail(null);
    if (user) {
      setGalat(null);
      panggil({ userId: user.id })
        .then((d) => aktif && setDetail(d))
        .catch((e) => aktif && setGalat(e.message));
    }
    return () => { aktif = false; };
  }, [user]);

  const Kartu = ({ judul, children }) => (
    <View style={s.kartu}>{judul ? <Text style={s.judul}>{judul}</Text> : null}{children}</View>
  );
  const Baris = ({ k, v }) => (
    <View style={s.baris}><Text style={s.redup}>{k}</Text><Text style={s.nilai}>{v ?? 'Belum ada'}</Text></View>
  );
  const Bar = ({ label, persen }) => (
    <View style={s.barWrap}>
      <View style={s.baris}><Text style={s.teks}>{label}</Text><Text style={s.nilai}>{persen}%</Text></View>
      <View style={s.track}><View style={[s.isi, { width: `${Math.min(100, persen)}%` }]} /></View>
    </View>
  );

  const r = info?.ringkasan;
  return (
    <SafeAreaView style={s.layar}>
      <View style={s.header}>
        <TouchableOpacity onPress={() => (user ? setUser(null) : navigation.goBack())} accessibilityLabel="Kembali">
          <Ionicons name="arrow-back" size={22} color={theme.text} />
        </TouchableOpacity>
        <Text style={s.h1}>{user ? user.nama : 'Dashboard AI'}</Text>
        <TouchableOpacity onPress={() => { setUser(null); muat(); }} accessibilityLabel="Muat ulang">
          <Ionicons name="refresh" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>
      {!user && (
        <View style={s.tabs}>
          {['Ringkasan', 'Pengguna', 'Cara kerja'].map((t) => (
            <TouchableOpacity key={t} style={[s.tab, tab === t && s.tabAktif]} onPress={() => setTab(t)}>
              <Text style={tab === t ? s.tabTeksAktif : s.redup}>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}
      <ScrollView contentContainerStyle={s.isiLayar}>
        {galat && <Text style={s.galat}>{galat}</Text>}
        {!galat && (!info || (user && !detail)) && <ActivityIndicator color={theme.primary} />}

        {!user && r && tab === 'Ringkasan' && (
          <>
            <Kartu judul="Hybrid Filtering (BPR + Content-Based)">
              <Baris k="Produk" v={r.produk} />
              <Baris k="Pengguna terdaftar" v={r.user} />
              <Baris k="Baris ranking tersimpan" v={r.baris} />
              <Baris k="Rekomendasi slot" v={r.slot} />
              <Baris k="Versi model hasil" v={r.versi} />
              <Baris k="Terakhir diperbarui" v={r.diperbarui && new Date(r.diperbarui).toLocaleString('id-ID')} />
            </Kartu>
            <Kartu judul="Sinyal yang digunakan">
              <Baris k="Catatan pembelian" v={r.pembelian} />
              <Baris k="Aktivitas tambah keranjang" v={r.keranjang} />
              <Baris k="Data pembelian bersama" v={r.adaNomorPesanan ? 'Tersedia' : 'Belum tersedia'} />
            </Kartu>
            {r.baris > 0 && r.slot === 0 && <Text style={s.galat}>Hasil tersimpan belum memuat data slot. Jalankan rekomendasi-update di server.</Text>}
          </>
        )}

        {!user && info && tab === 'Pengguna' && info.users.map((u) => (
          <TouchableOpacity key={u.id} style={s.kartu} onPress={() => setUser(u)}>
            <Text style={s.judul}>{u.nama}{u.role === 'admin' ? ' (admin)' : ''}</Text>
            <Text style={s.redup}>{u.beli + u.cart ? `${u.beli} catatan pembelian, ${u.cart} kali tambah keranjang` : 'Belum punya riwayat transaksi'}</Text>
          </TouchableOpacity>
        ))}

        {!user && tab === 'Cara kerja' && ALUR.map(([langkah, sumber], i) => (
          <View key={langkah} style={s.langkah}>
            <Text style={s.nomor}>{i + 1}</Text>
            <View style={s.flex}><Text style={s.teks}>{langkah}</Text><Text style={s.redup}>{sumber}</Text></View>
          </View>
        ))}

        {user && detail && (
          <>
            {detail.slots.length === 0 && (
              <Kartu><Text style={s.teks}>{detail.adaBaris ? 'Ranking ada, tetapi tanpa data slot.' : 'Belum ada rekomendasi tersimpan untuk pengguna ini.'}</Text></Kartu>
            )}
            {detail.slots.map((x) => (
              <Kartu key={x.product_id}>
                <View style={s.produk}>
                  {produk[x.product_id]?.image ? <Image source={{ uri: produk[x.product_id].image }} style={s.foto} /> : <View style={s.foto} />}
                  <View style={s.flex}>
                    <Text style={s.judul}>{x.posisi}. {produk[x.product_id]?.name || `Produk ${x.product_id}`}</Text>
                    <Text style={s.tipe}>{TIPE[x.tipe] || x.tipe}</Text>
                  </View>
                </View>
                <Text style={s.teks}>{x.alasan}</Text>
                {x.alasan_tambahan && <Text style={s.redup}>{x.alasan_tambahan}</Text>}
                {x.kemiripan != null && <Baris k="Skor kemiripan" v={x.kemiripan.toFixed(2)} />}
                {x.produk_dasar && <Baris k="Produk dasar" v={x.produk_dasar.nama} />}
                <Baris k="Strategi model" v={x.sinyal?.model?.strategi} />
                {x.rincian_kemiripan?.length > 0 && <Text style={s.redup}>Sumber kemiripan: {x.rincian_kemiripan.map((b) => `${b.blok} ${b.nilai}`).join(', ')}</Text>}
                {x.tag_sama?.length > 0 && <Text style={s.redup}>Tag yang sama: {x.tag_sama.map((t) => t.label).join(', ')}</Text>}
                {x.co_purchase && <Text style={s.redup}>Bersama {x.co_purchase.dengan_nama}: {x.co_purchase.pesanan} pesanan, {x.co_purchase.user} pembeli</Text>}
                {x.fallback && <Text style={s.redup}>Pengisi slot kosong; sudah dibeli {x.fallback.jumlah_dibeli} kali.</Text>}
                {x.eksplorasi && <Text style={s.redup}>Kemiripan tertinggi ke riwayat hanya {x.eksplorasi.kemiripan_maks_ke_riwayat}.</Text>}
              </Kartu>
            ))}
            <Kartu judul="Profil selera">
              {GRUP.map(([g, nama]) => (
                <View key={g}>
                  <Text style={s.sub}>{nama}</Text>
                  {detail.profil.tag.filter((t) => t.group === g).slice(0, 4).map((t) => <Bar key={t.slug} label={t.label} persen={t.persen} />)}
                </View>
              ))}
              <Text style={s.sub}>Kategori favorit</Text>
              {detail.profil.kategori.slice(0, 3).map((k) => <Bar key={k.kategori} label={k.kategori} persen={k.persen} />)}
              <Text style={s.redup}>Dihitung dari riwayat saat ini. Satu produk bisa punya beberapa tag.</Text>
            </Kartu>
            <Kartu judul="Riwayat">
              {detail.riwayat.length === 0 && <Text style={s.redup}>Belum ada riwayat.</Text>}
              {detail.riwayat.map((h) => <Baris key={h.product_id} k={h.nama} v={`beli ${h.jumlah_dibeli}, keranjang ${h.kali_keranjang}`} />)}
            </Kartu>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const buat = (t) => StyleSheet.create({
  layar: { flex: 1, backgroundColor: t.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  h1: { flex: 1, color: t.text, fontSize: 19, fontWeight: '700' },
  tabs: { flexDirection: 'row', paddingHorizontal: 16 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 10, borderBottomWidth: 2, borderBottomColor: t.border },
  tabAktif: { borderBottomColor: t.primary },
  tabTeksAktif: { color: t.primary, fontSize: 12, fontWeight: '700' },
  isiLayar: { padding: 16, gap: 12, paddingBottom: 40 },
  kartu: { backgroundColor: t.surface, borderRadius: 12, padding: 14, gap: 6 },
  judul: { color: t.text, fontSize: 14, fontWeight: '700' },
  sub: { color: t.text, fontSize: 12, fontWeight: '700', marginTop: 8 },
  teks: { color: t.text, fontSize: 13, flexShrink: 1 },
  redup: { color: t.textMuted, fontSize: 12, flexShrink: 1 },
  nilai: { color: t.text, fontSize: 12, fontWeight: '600', flexShrink: 1, textAlign: 'right' },
  baris: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  barWrap: { marginTop: 4, gap: 3 },
  track: { height: 8, borderRadius: 4, backgroundColor: t.border, overflow: 'hidden' },
  isi: { height: 8, backgroundColor: t.primary },
  produk: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  foto: { width: 56, height: 56, borderRadius: 8, backgroundColor: t.border },
  tipe: { color: t.primary, fontSize: 12, fontWeight: '600' },
  flex: { flex: 1 },
  langkah: { flexDirection: 'row', gap: 12 },
  nomor: { color: t.primary, fontSize: 18, fontWeight: '700', width: 22 },
  galat: { color: t.primary, fontSize: 13 },
});
