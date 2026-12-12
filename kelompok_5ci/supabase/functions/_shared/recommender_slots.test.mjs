// Uji lokal lapisan slot. Jalankan dari folder ini dengan Node 22+:
//   echo '{"type":"module"}' > ../package.json  (sementara, bila belum ada)  lalu  node recommender_slots.test.mjs
import assert from 'node:assert/strict';
import { data, USER } from './recommender_slots.fixture.mjs';
import { hitungRekomendasi } from './recommender_model.js';
import { KONFIGURASI_SLOT, profilSeleraUser, terapkanSlot } from './recommender_slots.js';

const hasil = hitungRekomendasi(data);
const out = terapkanSlot(data, hasil);
const nama = new Map(data.produk.map((p) => [p.id, p]));
const slotsOf = (rows, uid) => rows.filter((r) => r.user_id === uid && r.score_details.slot)
  .map((r) => ({ product_id: r.product_id, ...r.score_details.slot })).sort((a, b) => a.posisi - b.posisi);
const dibeliOleh = (uid) => new Set(data.penjualan.filter((r) => r.user_id === uid).map((r) => r.product_id));
let lulus = 0;
const uji = (judul, fn) => { fn(); lulus += 1; console.log('ok  -', judul); };

uji('maksimal 6 slot, tanpa produk ganda, stok > 0', () => {
  for (const uid of Object.values(USER)) {
    const s = slotsOf(out.rows, uid);
    assert.ok(s.length >= 1 && s.length <= KONFIGURASI_SLOT.total);
    assert.equal(new Set(s.map((x) => x.product_id)).size, s.length);
    s.forEach((x) => assert.ok(nama.get(x.product_id).stok > 0));
  }
});
uji('slot serupa lolos ambang dan tidak berisi produk yang sudah dibeli', () => {
  for (const uid of Object.values(USER)) {
    const beli = dibeliOleh(uid);
    for (const s of slotsOf(out.rows, uid).filter((x) => x.tipe === 'serupa')) {
      assert.ok(s.kemiripan >= KONFIGURASI_SLOT.ambangKemiripan);
      assert.ok(!beli.has(s.product_id));
      assert.ok(beli.has(s.produk_dasar.product_id));
    }
  }
});
uji('co-purchase memenuhi syarat minimum pesanan dan pembeli', () => {
  const co = Object.values(USER).flatMap((u) => slotsOf(out.rows, u)).filter((x) => x.tipe === 'co_purchase');
  assert.ok(co.length > 0);
  co.forEach((x) => {
    assert.ok(x.co_purchase.pesanan >= KONFIGURASI_SLOT.coPurchaseMinPesanan);
    assert.ok(x.co_purchase.user >= KONFIGURASI_SLOT.coPurchaseMinUser);
  });
});
uji('eksplorasi: belum pernah disentuh dan berbeda dari riwayat', () => {
  const disentuh = (uid) => new Set([...data.penjualan, ...data.keranjang].filter((r) => r.user_id === uid).map((r) => r.product_id));
  for (const uid of Object.values(USER)) {
    for (const s of slotsOf(out.rows, uid).filter((x) => x.tipe === 'eksplorasi')) {
      assert.ok(!disentuh(uid).has(s.product_id));
      assert.ok(s.eksplorasi.kemiripan_maks_ke_riwayat < KONFIGURASI_SLOT.ambangKemiripan);
    }
  }
});
uji('alasan berasal dari data (nama produk dasar / pesanan nyata)', () => {
  for (const uid of Object.values(USER)) {
    for (const s of slotsOf(out.rows, uid)) {
      if (s.tipe === 'serupa') assert.ok(s.alasan.includes(s.produk_dasar.nama));
      if (s.tipe === 'co_purchase') assert.ok(s.alasan.includes(`${s.co_purchase.pesanan} pesanan`));
    }
  }
});
uji('rekomendasi tiap user berbeda sesuai riwayatnya', () => {
  const daftar = Object.values(USER).map((u) => slotsOf(out.rows, u).map((x) => x.product_id).join(','));
  assert.ok(new Set(daftar).size >= 5);
});
uji('profil selera dihitung dari bobot interaksi (user F: gurih 100%, manis 50%)', () => {
  const profil = profilSeleraUser(data, USER.F);
  assert.equal(profil.tag.find((t) => t.slug === 'savory').persen, 100);
  assert.equal(profil.tag.find((t) => t.slug === 'sweet').persen, 50);
  assert.equal(profil.kategori.reduce((a, k) => a + k.persen, 0), 100);
});
uji('produk berstok 0 tidak pernah dipilih', () => {
  const kosong = { ...data, produk: data.produk.map((p) => (p.id === 'b892' ? { ...p, stok: 0 } : p)) };
  const o2 = terapkanSlot(kosong, hitungRekomendasi(kosong));
  Object.values(USER).forEach((u) => slotsOf(o2.rows, u).forEach((x) => assert.notEqual(x.product_id, 'b892')));
});
uji('hasil deterministik', () => {
  const o2 = terapkanSlot(data, hitungRekomendasi(data));
  assert.deepEqual(Object.values(USER).map((u) => slotsOf(o2.rows, u)), Object.values(USER).map((u) => slotsOf(out.rows, u)));
});
uji('user hanya keranjang: dasar = keranjang, tanpa fallback/co-purchase', () => {
  const g = { ...data, keranjang: [...data.keranjang, { user_id: 'u-baru', product_id: 'b892', aksi: 'tambah', created_at: '2026-12-11T00:00:00Z' }] };
  const o2 = terapkanSlot(g, hitungRekomendasi(g));
  const s = slotsOf(o2.rows, 'u-baru');
  assert.ok(s.length > 0);
  s.filter((x) => x.tipe === 'serupa').forEach((x) => assert.equal(x.produk_dasar.relasi, 'keranjang'));
  assert.ok(!s.some((x) => x.tipe === 'fallback' || x.tipe === 'co_purchase'));
  assert.ok(!s.some((x) => x.product_id === 'b892'));
});
uji('user tanpa riwayat tidak mendapat rekomendasi', () => {
  assert.equal(slotsOf(out.rows, 'u-tidak-ada').length, 0);
});
console.log(`\n${lulus} uji lulus`);
