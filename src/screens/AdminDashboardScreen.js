import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { supabase } from '../lib/supabase';
import { ambilSemuaProduk } from '../lib/produk';

const TIPE = { serupa: 'Produk serupa', co_purchase: 'Sering dibeli bersama', fallback: 'Fallback', eksplorasi: 'Eksplorasi' };
const GRUP = [['taste', 'Rasa'], ['texture', 'Tekstur'], ['ingredient', 'Bahan']];
const TABS = [['Ringkasan', 'stats-chart'], ['Pengguna', 'people'], ['Cara kerja', 'git-branch']];
// Warna pendamping; oranye tetap diambil dari tema aplikasi.
const A = { biru: '#3B82F6', toska: '#0F9D8A', ungu: '#8B5CF6', kuning: '#C98206', hijau: '#2E9E5B', pink: '#DB4F7A' };
const WARNA_TIPE = { co_purchase: A.toska, fallback: A.kuning, eksplorasi: A.ungu };
const WARNA_GRUP = { taste: A.pink, texture: A.toska, ingredient: A.hijau };
const FILTER = ['Semua', 'Aktif', 'Belum transaksi', 'Admin'];
const ALUR = [
  ['Kumpulkan data', A.biru, [['receipt-outline', 'Riwayat pembelian dan keranjang', 'Data']]],
  ['Kenali selera', A.toska, [
    ['person-outline', 'Profil preferensi pengguna', 'Content-Based'],
    ['pricetags-outline', 'Fitur produk: TF-IDF, kategori, tag', 'Content-Based'],
  ]],
  ['Susun peringkat', A.ungu, [
    ['podium-outline', 'Ranking hybrid (content-based saja bila data belum cukup)', 'BPR + Content-Based'],
    ['link-outline', 'Kemiripan antarproduk dan pembelian bersama', 'Lapisan slot'],
    ['grid-outline', 'Enam slot: 4 serupa, 1 dibeli bersama, 1 eksplorasi', 'Lapisan slot'],
  ]],
  ['Saring dan simpan', A.hijau, [
    ['filter-outline', 'Saring stok dan ambang 0,35; slot kosong diisi fallback', 'Aturan'],
    ['server-outline', 'Hasil disimpan untuk ditampilkan ke pengguna', 'Database'],
  ]],
];

async function panggil(body) {
  const { data, error } = await supabase.functions.invoke('rekomendasi-admin', { body });
  if (error) {
    const detail = await error.context?.json?.().catch(() => null);
    throw new Error(detail?.error || error.message);
  }
  return data;
}

// Komponen ditaruh di luar layar supaya tidak di-mount ulang setiap render.
function useGaya() {
  const { theme } = useTheme();
  const s = useMemo(() => buat(theme), [theme]);
  return { theme, s };
}

// Grafik batang vertikal tanpa library tambahan.
function Grafik({ data, maks, format = (n) => String(n) }) {
  const { theme, s } = useGaya();
  const puncak = maks ?? Math.max(4, Math.ceil(Math.max(0, ...data.map((d) => d.nilai)) / 4) * 4);
  if (!data.length) return <Text style={s.redup}>Belum ada data.</Text>;
  return (
    <View style={s.grafik}>
      <View style={s.sumbu}>
        {[1, 0.5, 0].map((f) => <Text key={f} style={s.kecil}>{format(puncak * f)}</Text>)}
      </View>
      <View style={s.flex}>
        <View style={s.plot}>
          {[0, 0.5, 1].map((f) => <View key={f} style={[s.grid, { bottom: f * 130 }]} />)}
          {data.map((d, i) => (
            <View key={d.id} style={s.kolom} accessible accessibilityLabel={`${d.label}: ${format(d.nilai)}`}>
              <Text style={s.kecil}>{format(d.nilai)}</Text>
              <View style={[s.batang, { height: Math.min(1, d.nilai / puncak) * 130, backgroundColor: [theme.primary, A.toska, A.ungu, A.biru, A.pink, A.kuning][i % 6] }]} />
            </View>
          ))}
        </View>
        <View style={s.labelRow}>
          {data.map((d) => <Text key={d.id} style={[s.kecil, s.label]} numberOfLines={1}>{d.label}</Text>)}
        </View>
      </View>
    </View>
  );
}

function Kartu({ judul, ikon, children }) {
  const { theme, s } = useGaya();
  return (
    <View style={s.kartu}>
      {judul ? (
        <View style={s.judulWrap}>
          {ikon && <Ionicons name={ikon} size={18} color={theme.primary} />}
          <Text style={s.judul}>{judul}</Text>
        </View>
      ) : null}
      {children}
    </View>
  );
}

function Baris({ k, v }) {
  const { s } = useGaya();
  return (
    <View style={s.baris}>
      <Text style={s.redup}>{k}</Text>
      <Text style={s.nilai}>{v ?? 'Belum ada'}</Text>
    </View>
  );
}

function Bar({ label, persen, teksNilai, warna }) {
  const { s } = useGaya();
  return (
    <View style={s.barWrap}>
      <View style={s.baris}>
        <Text style={s.teks}>{label}</Text>
        <Text style={s.nilai}>{teksNilai ?? `${persen}%`}</Text>
      </View>
      <View style={s.track}><View style={[s.isi, { width: `${Math.max(0, Math.min(100, persen))}%` }, warna && { backgroundColor: warna }]} /></View>
    </View>
  );
}

function KartuSlot({ x, p }) {
  const { theme, s } = useGaya();
  const [buka, setBuka] = useState(false);
  return (
    <View style={s.kartu}>
      <View style={s.produk}>
        <View>
          {p?.image ? (
            <Image source={{ uri: p.image }} style={s.foto} />
          ) : (
            <View style={[s.foto, s.tengah]}><Ionicons name="image-outline" size={24} color={theme.textMuted} /></View>
          )}
          <View style={s.posisi}><Text style={s.posisiTeks}>{x.posisi}</Text></View>
        </View>
        <View style={s.flex}>
          <Text style={s.judul}>{p?.name || `Produk ${x.product_id}`}</Text>
          <View style={[s.chip, { borderColor: WARNA_TIPE[x.tipe] || theme.primary }]}><Text style={[s.chipTeks, { color: WARNA_TIPE[x.tipe] || theme.primary }]}>{TIPE[x.tipe] || x.tipe}</Text></View>
        </View>
      </View>

      <Text style={s.teks} numberOfLines={buka ? undefined : 2}>{x.alasan}</Text>
      {buka && x.alasan_tambahan && <Text style={s.redup}>{x.alasan_tambahan}</Text>}
      {x.kemiripan != null && <Bar label="Skor kemiripan" persen={x.kemiripan * 100} teksNilai={x.kemiripan.toFixed(2)} />}

      <TouchableOpacity style={s.toggle} onPress={() => setBuka(!buka)} accessibilityRole="button" accessibilityState={{ expanded: buka }}>
        <Text style={s.link}>{buka ? 'Sembunyikan detail' : 'Lihat detail'}</Text>
        <Ionicons name={buka ? 'chevron-up' : 'chevron-down'} size={16} color={theme.primary} />
      </TouchableOpacity>

      {buka && (
        <View style={s.detail}>
          {x.produk_dasar && <Baris k="Produk dasar" v={x.produk_dasar.nama} />}
          <Baris k="Strategi model" v={x.sinyal?.model?.strategi} />
          {x.rincian_kemiripan?.length > 0 && <Text style={s.redup}>Sumber kemiripan: {x.rincian_kemiripan.map((b) => `${b.blok} ${b.nilai}`).join(', ')}</Text>}
          {x.tag_sama?.length > 0 && (
            <>
              <Text style={s.redup}>Tag yang sama</Text>
              <View style={s.chips}>
                {x.tag_sama.map((t) => <View key={t.label} style={s.chip}><Text style={s.chipTeks}>{t.label}</Text></View>)}
              </View>
            </>
          )}
          {x.co_purchase && <Text style={s.redup}>Bersama {x.co_purchase.dengan_nama}: {x.co_purchase.pesanan} pesanan, {x.co_purchase.user} pembeli</Text>}
          {x.fallback && <Text style={s.redup}>Pengisi slot kosong; sudah dibeli {x.fallback.jumlah_dibeli} kali.</Text>}
          {x.eksplorasi && <Text style={s.redup}>Kemiripan tertinggi ke riwayat hanya {x.eksplorasi.kemiripan_maks_ke_riwayat}.</Text>}
        </View>
      )}
    </View>
  );
}

export default function AdminDashboardScreen({ navigation }) {
  const { theme, s } = useGaya();
  const [tab, setTab] = useState('Ringkasan');
  const [info, setInfo] = useState(null);
  const [produk, setProduk] = useState({});
  const [laris, setLaris] = useState(null); // null = sedang dimuat, false = gagal
  const [user, setUser] = useState(null);
  const [detail, setDetail] = useState(null);
  const [galat, setGalat] = useState(null);
  const [cari, setCari] = useState('');
  const [filter, setFilter] = useState('Semua');

  const muat = useCallback(() => {
    setGalat(null);
    panggil({}).then(setInfo).catch((e) => setGalat(e.message));
    ambilSemuaProduk()
      .then((list) => setProduk(Object.fromEntries(list.map((p) => [String(p.id), p]))))
      .catch(() => {});
  }, []);
  useEffect(muat, [muat]);

  // Jumlah pembelian per produk = gabungan riwayat semua pengguna yang pernah membeli.
  useEffect(() => {
    if (!info) return undefined;
    let aktif = true;
    setLaris(null);
    (async () => {
      const pembeli = info.users.filter((u) => u.beli > 0);
      const jumlah = {};
      // 5 permintaan sekaligus supaya server tidak dibanjiri
      for (let i = 0; i < pembeli.length && aktif; i += 5) {
        const hasil = await Promise.all(pembeli.slice(i, i + 5).map((u) => panggil({ userId: u.id })));
        hasil.forEach((d) => d.riwayat.forEach((h) => {
          if (!h.jumlah_dibeli) return;
          const id = String(h.product_id);
          jumlah[id] = { id, nama: h.nama, total: (jumlah[id]?.total || 0) + h.jumlah_dibeli };
        }));
      }
      if (aktif) setLaris(Object.values(jumlah).sort((a, b) => b.total - a.total).slice(0, 5));
    })().catch(() => aktif && setLaris(false));
    return () => { aktif = false; };
  }, [info]);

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

  const r = info?.ringkasan;
  const total = (u) => u.beli + u.cart;
  const teraktif = [...(info?.users || [])].sort((a, b) => total(b) - total(a));
  const maksUser = Math.max(1, ...teraktif.map(total));
  const cocok = (u, f) => f === 'Semua' || (f === 'Aktif' && total(u) > 0) || (f === 'Belum transaksi' && !total(u)) || (f === 'Admin' && u.role === 'admin');
  const tampil = teraktif.filter((u) => cocok(u, filter) && (u.nama || '').toLowerCase().includes(cari.trim().toLowerCase()));
  const sinyal = (r?.pembelian || 0) + (r?.keranjang || 0);
  const persenBeli = sinyal ? Math.round(((r?.pembelian || 0) / sinyal) * 100) : 0;
  return (
    <SafeAreaView style={s.layar}>
      <View style={s.header}>
        <TouchableOpacity style={s.tombol} onPress={() => (user ? setUser(null) : navigation.goBack())} accessibilityLabel="Kembali">
          <Ionicons name="arrow-back" size={20} color={theme.text} />
        </TouchableOpacity>
        <Text style={s.h1} numberOfLines={1}>{user ? user.nama : 'Dashboard AI'}</Text>
        <TouchableOpacity style={s.tombol} onPress={() => { setUser(null); muat(); }} accessibilityLabel="Muat ulang">
          <Ionicons name="refresh" size={20} color={theme.text} />
        </TouchableOpacity>
      </View>

      {!user && (
        <View style={s.tabs}>
          {TABS.map(([t, ikon]) => {
            const aktif = tab === t;
            return (
              <TouchableOpacity key={t} style={[s.tab, aktif && s.tabAktif]} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: aktif }}>
                <Ionicons name={aktif ? ikon : `${ikon}-outline`} size={16} color={aktif ? '#fff' : theme.textMuted} />
                <Text style={aktif ? s.tabTeksAktif : s.redup}>{t}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      <ScrollView contentContainerStyle={s.isiLayar} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {galat && (
          <View style={s.peringatan}>
            <Ionicons name="alert-circle" size={20} color={theme.primary} />
            <Text style={[s.teks, s.flex]}>{galat}</Text>
          </View>
        )}
        {!galat && (!info || (user && !detail)) && <ActivityIndicator size="large" color={theme.primary} style={s.muatan} />}

        {!user && r && tab === 'Ringkasan' && (
          <>
            <View style={s.petak}>
              {[['Pengguna', r.user, 'people', A.biru], ['Produk', r.produk, 'cube', A.toska], ['Rekomendasi slot', r.slot, 'sparkles', theme.primary], ['Baris ranking', r.baris, 'list', A.ungu]].map(([k, v, ikon, w]) => (
                <View key={k} style={[s.stat, { borderTopColor: w }]}>
                  <View style={[s.ikon, { backgroundColor: w }]}><Ionicons name={ikon} size={16} color="#fff" /></View>
                  <Text style={s.angka} numberOfLines={1} adjustsFontSizeToFit>{v ?? '-'}</Text>
                  <Text style={s.redup}>{k}</Text>
                </View>
              ))}
            </View>
            <Kartu judul="Produk terlaris" ikon="trophy-outline">
              {laris === null && <ActivityIndicator color={theme.primary} />}
              {laris === false && <Text style={s.redup}>Gagal memuat data penjualan. Ketuk tombol muat ulang di atas.</Text>}
              {laris && laris.length === 0 && <Text style={s.redup}>Belum ada data penjualan.</Text>}
              {(laris || []).map(({ id, nama, total: terjual }, i) => {
                const p = produk[id];
                return (
                  <View key={id} style={s.produk}>
                    <View style={[s.ikon, { backgroundColor: [A.kuning, A.biru, A.toska][i] || A.ungu }]}>
                      <Text style={s.posisiTeks}>{i + 1}</Text>
                    </View>
                    {p?.image ? <Image source={{ uri: p.image }} style={s.fotoKecil} /> : <View style={s.fotoKecil} />}
                    <View style={s.flex}>
                      <Bar label={p?.name || nama} persen={(terjual / laris[0].total) * 100} teksNilai={`${terjual} dibeli`} warna={[A.kuning, A.biru, A.toska][i] || A.ungu} />
                    </View>
                  </View>
                );
              })}
            </Kartu>
            <Kartu judul="Pengguna paling aktif">
              <Text style={s.redup}>Jumlah pembelian + tambah keranjang</Text>
              <Grafik data={teraktif.slice(0, 5).map((u) => ({ id: u.id, label: (u.nama || '?').split(' ')[0], nilai: total(u) }))} />
            </Kartu>
            <Kartu judul="Komposisi sinyal">
              <View style={s.tumpuk}>
                {sinyal > 0 && <View style={{ flex: r.pembelian || 0, backgroundColor: theme.primary }} />}
                {sinyal > 0 && <View style={{ flex: r.keranjang || 0, backgroundColor: A.toska }} />}
              </View>
              {[['Pembelian', r.pembelian, persenBeli, theme.primary], ['Tambah keranjang', r.keranjang, sinyal ? 100 - persenBeli : 0, A.toska]].map(([k, v, p, w]) => (
                <View key={k} style={s.judulWrap}>
                  <View style={[s.titik, { backgroundColor: w }]} />
                  <Text style={[s.teks, s.flex]}>{k}</Text>
                  <Text style={s.nilai}>{v ?? 0} ({p}%)</Text>
                </View>
              ))}
            </Kartu>
            <Kartu judul="Status model">
              <Baris k="Versi" v={r.versi} />
              <Baris k="Diperbarui" v={r.diperbarui && new Date(r.diperbarui).toLocaleString('id-ID')} />
              <Baris k="Data pembelian bersama" v={r.adaNomorPesanan ? 'Tersedia' : 'Belum tersedia'} />
            </Kartu>
            {r.baris > 0 && r.slot === 0 && (
              <View style={s.peringatan}>
                <Ionicons name="warning-outline" size={20} color={theme.primary} />
                <Text style={[s.teks, s.flex]}>Hasil tersimpan belum memuat data slot. Jalankan rekomendasi-update di server.</Text>
              </View>
            )}
          </>
        )}

        {!user && info && tab === 'Pengguna' && (
          <>
            <View style={s.cari}>
              <Ionicons name="search" size={18} color={theme.textMuted} />
              <TextInput style={s.input} value={cari} onChangeText={setCari} placeholder="Cari nama pengguna" placeholderTextColor={theme.textMuted} autoCorrect={false} />
              {cari !== '' && (
                <TouchableOpacity onPress={() => setCari('')} accessibilityLabel="Hapus pencarian">
                  <Ionicons name="close-circle" size={18} color={theme.textMuted} />
                </TouchableOpacity>
              )}
            </View>
            <View style={s.chips}>
              {FILTER.map((f) => (
                <TouchableOpacity key={f} style={[s.pil, filter === f && s.tabAktif]} onPress={() => setFilter(f)} accessibilityState={{ selected: filter === f }}>
                  <Text style={filter === f ? s.tabTeksAktif : s.redup}>{f} ({teraktif.filter((u) => cocok(u, f)).length})</Text>
                </TouchableOpacity>
              ))}
            </View>
            {tampil.length === 0 && <Text style={s.redup}>Tidak ada pengguna yang cocok. Coba nama atau filter lain.</Text>}
            {tampil.map((u) => (
              <TouchableOpacity key={u.id} style={[s.kartu, s.produk]} onPress={() => setUser(u)}>
                <View style={[s.avatar, { backgroundColor: Object.values(A)[((u.nama || '?').charCodeAt(0) || 0) % 6] }]}>
                  <Text style={s.posisiTeks}>{(u.nama || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <View style={s.flex}>
                  <View style={s.judulWrap}>
                    <Text style={[s.judul, s.susut]} numberOfLines={1}>{u.nama}</Text>
                    {u.role === 'admin' && <Ionicons name="shield-checkmark" size={15} color={A.ungu} accessibilityLabel="Admin" />}
                  </View>
                  {total(u) ? (
                    <View style={s.hitung}>
                      <Ionicons name="bag-check-outline" size={14} color={theme.primary} />
                      <Text style={s.redup}>{u.beli} beli</Text>
                      <Ionicons name="cart-outline" size={14} color={A.toska} style={s.sela} />
                      <Text style={s.redup}>{u.cart} keranjang</Text>
                    </View>
                  ) : <Text style={s.redup}>Belum ada transaksi</Text>}
                </View>
                <Ionicons name="chevron-forward" size={18} color={theme.textMuted} />
              </TouchableOpacity>
            ))}
          </>
        )}

        {!user && tab === 'Cara kerja' && (
          <>
            {ALUR.map(([fase, w, daftar], i) => (
              <View key={fase} style={[s.kartu, s.fase, { borderLeftColor: w }]}>
                <View style={s.judulWrap}>
                  <View style={[s.ikon, { backgroundColor: w }]}><Text style={s.posisiTeks}>{i + 1}</Text></View>
                  <Text style={s.judul}>{fase}</Text>
                </View>
                {daftar.map(([ikon, langkah, sumber]) => (
                  <View key={langkah} style={s.langkah}>
                    <Ionicons name={ikon} size={20} color={w} />
                    <View style={s.flex}>
                      <Text style={s.teks}>{langkah}</Text>
                      <Text style={s.redup}>{sumber}</Text>
                    </View>
                  </View>
                ))}
              </View>
            ))}
            <Kartu judul="Isi 6 slot rekomendasi">
              <View style={s.slotRow}>
                {[theme.primary, theme.primary, theme.primary, theme.primary, A.toska, A.ungu].map((w, i) => (
                  <View key={i} style={[s.slot, { backgroundColor: w }]}><Text style={s.posisiTeks}>{i + 1}</Text></View>
                ))}
              </View>
              {[['4 produk serupa', theme.primary], ['1 sering dibeli bersama', A.toska], ['1 eksplorasi', A.ungu]].map(([k, w]) => (
                <View key={k} style={s.judulWrap}>
                  <View style={[s.titik, { backgroundColor: w }]} />
                  <Text style={s.teks}>{k}</Text>
                </View>
              ))}
            </Kartu>
          </>
        )}

        {user && detail && (
          <>
            <Text style={s.seksi}>Rekomendasi</Text>
            {detail.slots.length === 0 && (
              <Kartu><Text style={s.teks}>{detail.adaBaris ? 'Ranking ada, tetapi tanpa data slot.' : 'Belum ada rekomendasi tersimpan untuk pengguna ini.'}</Text></Kartu>
            )}
            {detail.slots.some((x) => x.kemiripan != null) && (
              <Kartu judul="Skor kemiripan per slot">
                <Grafik maks={1} format={(n) => n.toFixed(2)} data={detail.slots.filter((x) => x.kemiripan != null).map((x) => ({ id: x.product_id, label: `#${x.posisi}`, nilai: x.kemiripan }))} />
              </Kartu>
            )}
            {detail.slots.map((x) => <KartuSlot key={x.product_id} x={x} p={produk[x.product_id]} />)}

            <Text style={s.seksi}>Tentang pengguna</Text>
            <Kartu judul="Profil selera" ikon="heart-outline">
              {GRUP.map(([g, nama]) => {
                const tags = detail.profil.tag.filter((t) => t.group === g).slice(0, 4);
                return (
                  <View key={g}>
                    <Text style={s.sub}>{nama}</Text>
                    {tags.length === 0 && <Text style={s.redup}>Belum ada data.</Text>}
                    {tags.map((t) => <Bar key={t.slug} label={t.label} persen={t.persen} warna={WARNA_GRUP[g]} />)}
                  </View>
                );
              })}
              <Text style={s.sub}>Kategori favorit</Text>
              {detail.profil.kategori.slice(0, 3).map((k) => <Bar key={k.kategori} label={k.kategori} persen={k.persen} warna={A.biru} />)}
              <Text style={[s.redup, s.catatan]}>Dihitung dari riwayat saat ini. Satu produk bisa punya beberapa tag.</Text>
            </Kartu>
            <Kartu judul="Riwayat" ikon="time-outline">
              {detail.riwayat.length === 0 && <Text style={s.redup}>Belum ada riwayat.</Text>}
              {detail.riwayat.map((h) => (
                <Bar
                  key={h.product_id}
                  label={h.nama}
                  persen={((h.jumlah_dibeli + h.kali_keranjang) / Math.max(1, ...detail.riwayat.map((y) => y.jumlah_dibeli + y.kali_keranjang))) * 100}
                  teksNilai={`beli ${h.jumlah_dibeli}, keranjang ${h.kali_keranjang}`}
                />
              ))}
            </Kartu>

            <Text style={s.seksi}>Yang direkomendasikan sistem</Text>
            <Kartu>
              {detail.slots.length === 0 && <Text style={s.redup}>Belum ada rekomendasi untuk pengguna ini.</Text>}
              <View style={s.hasilGrid}>
                {detail.slots.map((x) => {
                  const p = produk[x.product_id];
                  const w = WARNA_TIPE[x.tipe] || theme.primary;
                  return (
                    <View key={x.product_id} style={s.hasil}>
                      <View>
                        {p?.image ? <Image source={{ uri: p.image }} style={s.hasilFoto} /> : <View style={s.hasilFoto} />}
                        <View style={[s.posisi, { backgroundColor: w }]}><Text style={s.posisiTeks}>{x.posisi}</Text></View>
                      </View>
                      <Text style={s.judul} numberOfLines={2}>{p?.name || `Produk ${x.product_id}`}</Text>
                      <Text style={[s.chipTeks, { color: w }]}>{TIPE[x.tipe] || x.tipe}</Text>
                    </View>
                  );
                })}
              </View>
            </Kartu>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const buat = (t) => StyleSheet.create({
  layar: { flex: 1, backgroundColor: t.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  tombol: { width: 40, height: 40, borderRadius: 20, backgroundColor: t.surface, alignItems: 'center', justifyContent: 'center' },
  h1: { flex: 1, color: t.text, fontSize: 20, fontWeight: '800' },
  tabs: { flexDirection: 'row', marginHorizontal: 16, padding: 4, gap: 4, borderRadius: 14, backgroundColor: t.surface },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, borderRadius: 10 },
  tabAktif: { backgroundColor: t.primary },
  tabTeksAktif: { color: '#fff', fontSize: 12, fontWeight: '700' },
  isiLayar: { padding: 16, gap: 12, paddingBottom: 40 },
  muatan: { marginVertical: 32 },

  petak: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: t.surface, borderRadius: 16, padding: 14, borderTopWidth: 4 },
  angka: { color: t.text, fontSize: 28, fontWeight: '800', marginTop: 4 },
  grafik: { flexDirection: 'row', gap: 8, marginTop: 4 },
  sumbu: { height: 130, marginTop: 18, justifyContent: 'space-between', alignItems: 'flex-end' },
  plot: { height: 148, flexDirection: 'row', alignItems: 'flex-end' },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: t.border },
  kolom: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  batang: { width: '55%', maxWidth: 32, borderTopLeftRadius: 6, borderTopRightRadius: 6 },
  labelRow: { flexDirection: 'row', marginTop: 6 },
  label: { flex: 1, textAlign: 'center' },
  kecil: { color: t.textMuted, fontSize: 10 },
  tumpuk: { height: 20, flexDirection: 'row', borderRadius: 10, overflow: 'hidden', backgroundColor: t.border },
  titik: { width: 10, height: 10, borderRadius: 5 },
  jarak: { marginVertical: 6 },

  kartu: { backgroundColor: t.surface, borderRadius: 18, padding: 16, gap: 10 },
  judulWrap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  judul: { color: t.text, fontSize: 15, fontWeight: '700' },
  seksi: { color: t.text, fontSize: 17, fontWeight: '800', marginTop: 8 },
  sub: { color: t.text, fontSize: 13, fontWeight: '700', marginTop: 6, marginBottom: 4 },
  teks: { color: t.text, fontSize: 13, lineHeight: 19, flexShrink: 1 },
  redup: { color: t.textMuted, fontSize: 12, lineHeight: 18, flexShrink: 1 },
  nilai: { color: t.text, fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'right' },
  baris: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },

  barWrap: { marginTop: 4, gap: 6 },
  track: { height: 6, borderRadius: 3, backgroundColor: t.border, overflow: 'hidden' },
  isi: { height: 6, borderRadius: 3, backgroundColor: t.primary },

  produk: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  foto: { width: 72, height: 72, borderRadius: 14, backgroundColor: t.border },
  tengah: { alignItems: 'center', justifyContent: 'center' },
  posisi: { position: 'absolute', top: -6, left: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' },
  posisiTeks: { color: '#fff', fontSize: 12, fontWeight: '800' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: t.border, backgroundColor: t.background },
  chipTeks: { color: t.primary, fontSize: 11, fontWeight: '700' },
  toggle: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border },
  link: { color: t.primary, fontSize: 12, fontWeight: '700' },
  detail: { gap: 8 },

  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: t.primary, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  susut: { flexShrink: 1 },
  langkah: { flexDirection: 'row', gap: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: t.border },
  fase: { borderLeftWidth: 5 },
  ikon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  cari: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 14, backgroundColor: t.surface, borderWidth: 1, borderColor: t.border },
  input: { flex: 1, paddingVertical: 12, color: t.text, fontSize: 14 },
  pil: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: t.surface },
  hitung: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  sela: { marginLeft: 10 },
  slotRow: { flexDirection: 'row', gap: 6 },
  slot: { flex: 1, height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  fotoKecil: { width: 44, height: 44, borderRadius: 10, backgroundColor: t.border },
  hasilGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 16 },
  hasil: { width: '48%', gap: 4 },
  hasilFoto: { width: '100%', height: 100, borderRadius: 12, backgroundColor: t.border },
  riwayat: { paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: t.border },
  peringatan: { flexDirection: 'row', gap: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: t.primary, backgroundColor: t.surface },
});
