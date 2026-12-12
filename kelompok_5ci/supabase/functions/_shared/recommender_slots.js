/*
 * Chikara Bake — lapisan slot rekomendasi (produksi, JavaScript)
 *
 * Dipasang DI ATAS ranking hasil hitungRekomendasi(). Ranking BPR/konten dan
 * skor tidak diubah (paritas dengan train.py tetap terjaga). Modul ini hanya:
 *   1. menghitung kemiripan antar produk (kosinus fitur berbobot yang sama),
 *   2. menghitung sinyal "sering dibeli bersama" dari tabel penjualan,
 *   3. menyusun maksimal 6 slot per user beserta alasan yang berasal dari data,
 *   4. menghitung profil selera user (persentase bobot interaksi per tag).
 * Harga tidak pernah dibaca.
 */
import { BLOCKS, buildFeatureBlocks, buildInteractionRows } from './recommender_model.js';

export const SLOT_VERSION = 'chikara-slots-v1.0.0';

export const KONFIGURASI_SLOT = Object.freeze({
  total: 6,
  slotSerupa: 4,
  slotCoPurchase: 1,
  slotEksplorasi: 1,
  // Kemiripan minimum (0-1) agar produk boleh disebut "mirip". Dikalibrasi dari
  // distribusi kemiripan katalog (celah alami antara 0,363 dan 0,259 pada 153 pasangan 18 produk; lihat recommender_slots.test.mjs).
  ambangKemiripan: 0.35,
  coPurchaseMinPesanan: 2,
  coPurchaseMinUser: 2,
  // Tag dianggap "disukai" bila muncul pada >= 50% bobot interaksi user.
  ambangPreferensi: 0.5,
});

export const METODE_PROFIL =
  'Persentase = jumlah bobot interaksi (pembelian dan keranjang) pada produk yang memiliki tag tersebut '
  + 'dibagi total bobot semua interaksi user. Satu produk bisa punya beberapa tag, sehingga persentase '
  + 'antar tag tidak harus berjumlah 100%.';

const EPS = 1e-12;
const bulat = (value, digits = 4) => {
  const f = 10 ** digits;
  return Math.round(Number(value) * f) / f;
};
const tersedia = (product) => (product.stok == null ? true : Number(product.stok) > 0);

function dot(a, b) {
  let sum = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) sum += a[i] * b[i];
  return sum;
}

function tagsOf(product) {
  return (Array.isArray(product.tags) ? product.tags : [])
    .filter((tag) => tag && tag.slug && tag.tag_type)
    .map((tag) => ({
      slug: String(tag.slug).toLowerCase(),
      tag_type: String(tag.tag_type).toLowerCase(),
      label: tag.label_id ? String(tag.label_id) : String(tag.slug).replaceAll('-', ' '),
    }));
}

/**
 * Kosinus antar vektor fitur berbobot (TF-IDF, kategori, tag). Nilai 0-1 dan
 * dapat diuraikan per blok: rincian[blok] = bobot^2 * dot(blok_a, blok_b) / (|a||b|).
 */
export function buatPenghitungKemiripan(products, featureSet = buildFeatureBlocks(products)) {
  const rowsOf = (key, i) => featureSet.blocks[key].rows[i];
  const norm2 = products.map((_, i) => BLOCKS.reduce(
    (sum, { key, weight }) => sum + (rowsOf(key, i).some((v) => v !== 0) ? weight * weight : 0), 0));
  const cache = new Map();
  return function kemiripan(i, j) {
    const key = i < j ? `${i}|${j}` : `${j}|${i}`;
    if (cache.has(key)) return cache.get(key);
    const denom = Math.sqrt(norm2[i] * norm2[j]);
    const rincian = {};
    let skor = 0;
    if (denom > EPS) {
      for (const { key: block, weight } of BLOCKS) {
        const value = (weight * weight * dot(rowsOf(block, i), rowsOf(block, j))) / denom;
        if (value > 0) rincian[block] = value;
        skor += value;
      }
    }
    const result = { skor: Math.min(1, skor), rincian };
    cache.set(key, result);
    return result;
  };
}

/** Sinyal "sering dibeli bersama": pasangan produk dalam pesanan yang sama (nomor_pesanan). */
export function hitungCoPurchase(penjualan, idValid = null) {
  const orders = new Map();
  for (const row of penjualan || []) {
    if (!row?.user_id || row.product_id == null || !row.nomor_pesanan) continue;
    const pid = String(row.product_id);
    if (idValid && !idValid.has(pid)) continue;
    const key = `${row.user_id}|${row.nomor_pesanan}`;
    if (!orders.has(key)) orders.set(key, { user: String(row.user_id), items: new Set() });
    orders.get(key).items.add(pid);
  }
  const pesananProduk = new Map();
  const pasangan = new Map();
  let multi = 0;
  for (const [key, order] of orders) {
    const items = [...order.items].sort();
    if (items.length >= 2) multi += 1;
    for (const pid of items) {
      if (!pesananProduk.has(pid)) pesananProduk.set(pid, new Set());
      pesananProduk.get(pid).add(key);
    }
    for (let a = 0; a < items.length; a += 1) {
      for (let b = a + 1; b < items.length; b += 1) {
        const pair = `${items[a]}|${items[b]}`;
        if (!pasangan.has(pair)) pasangan.set(pair, { pesanan: new Set(), user: new Set() });
        pasangan.get(pair).pesanan.add(key);
        pasangan.get(pair).user.add(order.user);
      }
    }
  }
  return {
    jumlahPesanan: orders.size,
    jumlahPesananMultiItem: multi,
    pesananProduk: (pid) => pesananProduk.get(pid)?.size || 0,
    pasangan(a, b) {
      const entry = pasangan.get(a < b ? `${a}|${b}` : `${b}|${a}`);
      return entry ? { pesanan: entry.pesanan.size, user: entry.user.size } : null;
    },
  };
}

/** Profil selera: persentase bobot interaksi pada produk yang bertag / berkategori tertentu. */
export function hitungProfilSelera(userInteractions, byId) {
  let total = 0;
  const tagAgg = new Map();
  const kategoriAgg = new Map();
  for (const item of userInteractions) {
    const product = byId.get(item.product_id);
    if (!product) continue;
    total += item.weight;
    const kategori = String(product.kategori || '-');
    kategoriAgg.set(kategori, (kategoriAgg.get(kategori) || 0) + item.weight);
    const seen = new Set();
    for (const tag of tagsOf(product)) {
      const key = `${tag.tag_type}:${tag.slug}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const entry = tagAgg.get(key) || { slug: tag.slug, group: tag.tag_type, label: tag.label, bobot: 0 };
      entry.bobot += item.weight;
      tagAgg.set(key, entry);
    }
  }
  const persen = (value) => (total > 0 ? bulat((100 * value) / total, 1) : 0);
  return {
    metode: METODE_PROFIL,
    total_bobot: bulat(total, 3),
    tag: [...tagAgg.values()]
      .map(({ slug, group, label, bobot }) => ({ slug, group, label, persen: persen(bobot) }))
      .sort((a, b) => b.persen - a.persen || a.slug.localeCompare(b.slug)),
    kategori: [...kategoriAgg.entries()]
      .map(([kategori, bobot]) => ({ kategori, persen: persen(bobot) }))
      .sort((a, b) => b.persen - a.persen || a.kategori.localeCompare(b.kategori)),
  };
}

function bangunKonteks(data) {
  const products = (data.produk || []).filter((p) => p?.id != null).map((p) => ({ ...p, id: String(p.id) }));
  const byId = new Map(products.map((p) => [p.id, p]));
  const featureSet = buildFeatureBlocks(products);
  const interactions = buildInteractionRows(data, byId.keys());
  const byUser = new Map();
  for (const row of interactions) {
    if (!byUser.has(row.user_id)) byUser.set(row.user_id, []);
    byUser.get(row.user_id).push(row);
  }
  return { products, byId, featureSet, interactions, byUser };
}

/** Profil selera satu user (dihitung langsung dari data, deterministik). */
export function profilSeleraUser(data, userId) {
  const { byId, byUser } = bangunKonteks(data);
  return hitungProfilSelera(byUser.get(String(userId)) || [], byId);
}

/** Riwayat ringkas satu user: produk, jumlah dibeli, berapa kali masuk keranjang. */
export function ringkasRiwayat(data, userId) {
  const { byId, byUser } = bangunKonteks(data);
  return (byUser.get(String(userId)) || [])
    .slice()
    .sort((a, b) => b.weight - a.weight || a.product_id.localeCompare(b.product_id))
    .map((row) => ({
      product_id: row.product_id,
      nama: byId.get(row.product_id)?.nama ?? null,
      kategori: byId.get(row.product_id)?.kategori ?? null,
      jumlah_dibeli: row.quantity,
      kali_keranjang: row.cart_adds,
      bobot: bulat(row.weight, 3),
    }));
}

function susunAlasan(tipe, d) {
  if (tipe === 'serupa') {
    return `Mirip ${d.produk_dasar.nama} yang pernah kamu ${d.produk_dasar.relasi === 'beli' ? 'beli' : 'masukkan ke keranjang'}.`;
  }
  if (tipe === 'co_purchase') {
    return `Sering dibeli bersama ${d.co_purchase.dengan_nama} (${d.co_purchase.pesanan} pesanan).`;
  }
  if (tipe === 'fallback') return 'Produk yang sering kamu beli.';
  return 'Pilihan baru untuk mencoba sesuatu yang berbeda.';
}

function susunSlotUser(ctx, userId, riwayat, rankByProduct) {
  const { cfg, products, byId, indexOf, kemiripan, coPurchase, featureSet } = ctx;
  const profil = hitungProfilSelera(riwayat, byId);
  const persenTag = new Map(profil.tag.map((t) => [`${t.group}:${t.slug}`, t.persen / 100]));

  const dibeli = new Map(riwayat.filter((r) => r.bought).map((r) => [r.product_id, r]));
  const keranjangSaja = new Map(riwayat.filter((r) => !r.bought).map((r) => [r.product_id, r]));
  const adaPembelian = dibeli.size > 0;
  const dasar = adaPembelian ? dibeli : keranjangSaja;
  const relasiDasar = adaPembelian ? 'beli' : 'keranjang';
  const tersentuh = new Set([...dibeli.keys(), ...keranjangSaja.keys()]);
  const dikecualikanSerupa = adaPembelian ? new Set(dibeli.keys()) : tersentuh;
  const skorModel = (pid) => rankByProduct.get(pid)?.skor ?? Number.NEGATIVE_INFINITY;
  const urut = (a, b, ...keys) => {
    for (const key of keys) {
      const diff = b[key] - a[key];
      if (Math.abs(diff) > EPS) return diff;
    }
    return a.id.localeCompare(b.id);
  };

  const kandidat = products.filter((p) => tersedia(p) && !dikecualikanSerupa.has(p.id));

  // Kemiripan terbaik tiap kandidat terhadap produk dasar riwayat.
  const kemiripanKandidat = kandidat.map((product) => {
    let terbaik = null;
    for (const [baseId, item] of dasar) {
      const s = kemiripan(indexOf.get(product.id), indexOf.get(baseId));
      if (!terbaik || s.skor > terbaik.skor + EPS
        || (Math.abs(s.skor - terbaik.skor) <= EPS && item.weight > terbaik.bobot)) {
        terbaik = { baseId, skor: s.skor, rincian: s.rincian, bobot: item.weight };
      }
    }
    return { id: product.id, product, ...terbaik };
  }).filter((x) => x.baseId);

  // Sinyal co-purchase: pasangan dengan produk yang pernah DIBELI user.
  const coKandidat = [];
  if (adaPembelian) {
    for (const product of kandidat) {
      if (dibeli.has(product.id)) continue;
      let terbaik = null;
      for (const baseId of dibeli.keys()) {
        const pair = coPurchase.pasangan(baseId, product.id);
        if (!pair || pair.pesanan < cfg.coPurchaseMinPesanan || pair.user < cfg.coPurchaseMinUser) continue;
        const dasarPesanan = coPurchase.pesananProduk(baseId);
        const confidence = dasarPesanan > 0 ? pair.pesanan / dasarPesanan : 0;
        if (!terbaik || confidence > terbaik.confidence + EPS
          || (Math.abs(confidence - terbaik.confidence) <= EPS && pair.pesanan > terbaik.pesanan)) {
          terbaik = { baseId, confidence, pesanan: pair.pesanan, user: pair.user };
        }
      }
      if (terbaik) coKandidat.push({ id: product.id, product, skor: skorModel(product.id), ...terbaik });
    }
  }
  const infoCo = new Map(coKandidat.map((c) => [c.id, c]));

  const dipilih = [];
  const terpakai = new Set();
  const tambah = (tipe, id, extra = {}) => { terpakai.add(id); dipilih.push({ tipe, id, ...extra }); };

  // 1. Co-purchase dipilih lebih dulu agar tidak "dimakan" slot serupa.
  coKandidat
    .sort((a, b) => urut(a, b, 'confidence', 'pesanan', 'skor'))
    .slice(0, cfg.slotCoPurchase)
    .forEach((c) => tambah('co_purchase', c.id));

  // 2. Produk serupa yang lolos ambang kemiripan.
  kemiripanKandidat
    .filter((x) => x.skor >= cfg.ambangKemiripan && !terpakai.has(x.id))
    .map((x) => ({ ...x, model: skorModel(x.id) }))
    .sort((a, b) => urut(a, b, 'skor', 'model'))
    .slice(0, cfg.slotSerupa)
    .forEach((x) => tambah('serupa', x.id));

  // 3. Eksplorasi: belum pernah disentuh, tidak mirip dengan kebiasaan, skor model tertinggi.
  const eksplorasi = kandidat
    .filter((p) => !tersentuh.has(p.id) && !terpakai.has(p.id))
    .map((p) => {
      let maks = 0;
      for (const baseId of tersentuh) maks = Math.max(maks, kemiripan(indexOf.get(p.id), indexOf.get(baseId)).skor);
      return { id: p.id, maksKemiripan: maks, model: skorModel(p.id) };
    })
    .filter((x) => x.maksKemiripan < cfg.ambangKemiripan)
    .sort((a, b) => urut(a, b, 'model'))
    .slice(0, cfg.slotEksplorasi);
  eksplorasi.forEach((x) => tambah('eksplorasi', x.id, { maksKemiripan: x.maksKemiripan }));

  // 4. Fallback: slot yang masih kosong diisi produk yang paling sering dibeli user.
  const sisa = cfg.total - dipilih.length;
  if (sisa > 0) {
    [...dibeli.values()]
      .filter((r) => tersedia(byId.get(r.product_id)) && !terpakai.has(r.product_id))
      .map((r) => ({ id: r.product_id, quantity: r.quantity, weight: r.weight, cart_adds: r.cart_adds }))
      .sort((a, b) => urut(a, b, 'quantity', 'weight'))
      .slice(0, sisa)
      .forEach((x) => tambah('fallback', x.id, { quantity: x.quantity }));
  }

  // Urutan tampil: serupa, co-purchase, fallback, eksplorasi (eksplorasi selalu di akhir).
  const prioritas = { serupa: 0, co_purchase: 1, fallback: 2, eksplorasi: 3 };
  dipilih.sort((a, b) => prioritas[a.tipe] - prioritas[b.tipe]);

  const simById = new Map(kemiripanKandidat.map((x) => [x.id, x]));
  const slots = dipilih.map((pick, index) => {
    const product = byId.get(pick.id);
    const rank = rankByProduct.get(pick.id);
    const detail = {
      versi: SLOT_VERSION,
      posisi: index + 1,
      tipe: pick.tipe,
      asal: pick.tipe === 'fallback' ? 'fallback' : pick.tipe === 'eksplorasi' ? 'eksplorasi' : 'utama',
      kemiripan: null,
      rincian_kemiripan: null,
      produk_dasar: null,
      tag_sama: [],
      co_purchase: null,
      selera_cocok: [],
      fallback: null,
      eksplorasi: null,
    };

    const sim = simById.get(pick.id);
    if (sim) {
      const baseProduct = byId.get(sim.baseId);
      detail.kemiripan = bulat(sim.skor);
      detail.rincian_kemiripan = Object.entries(sim.rincian)
        .map(([blok, nilai]) => ({ blok, nilai: bulat(nilai) }))
        .sort((a, b) => b.nilai - a.nilai)
        .slice(0, 4);
      if (pick.tipe === 'serupa' || pick.tipe === 'co_purchase') {
        detail.produk_dasar = { product_id: sim.baseId, nama: baseProduct?.nama ?? null, relasi: relasiDasar };
        const tagBase = new Set(tagsOf(baseProduct || {}).map((t) => `${t.tag_type}:${t.slug}`));
        detail.tag_sama = tagsOf(product).filter((t) => tagBase.has(`${t.tag_type}:${t.slug}`))
          .slice(0, 4).map((t) => ({ group: t.tag_type, slug: t.slug, label: t.label }));
      }
    }
    const co = infoCo.get(pick.id);
    if (co) {
      detail.co_purchase = {
        dengan_product_id: co.baseId,
        dengan_nama: byId.get(co.baseId)?.nama ?? null,
        pesanan: co.pesanan,
        user: co.user,
        confidence: bulat(co.confidence),
      };
      if (pick.tipe === 'co_purchase' && !detail.produk_dasar) {
        detail.produk_dasar = { product_id: co.baseId, nama: byId.get(co.baseId)?.nama ?? null, relasi: 'beli' };
      }
    }
    // Petunjuk selera hanya untuk slot yang memang berbasis riwayat (bukan fallback/eksplorasi).
    detail.selera_cocok = (pick.tipe === 'serupa' || pick.tipe === 'co_purchase' ? tagsOf(product) : [])
      .filter((t) => ['taste', 'texture', 'ingredient', 'drink_base'].includes(t.tag_type))
      .map((t) => ({ group: t.tag_type, slug: t.slug, label: t.label, persen: bulat(100 * (persenTag.get(`${t.tag_type}:${t.slug}`) || 0), 1) }))
      .filter((t) => t.persen >= cfg.ambangPreferensi * 100)
      .sort((a, b) => b.persen - a.persen)
      .slice(0, 2);
    if (pick.tipe === 'fallback') detail.fallback = { jumlah_dibeli: pick.quantity };
    if (pick.tipe === 'eksplorasi') detail.eksplorasi = { kemiripan_maks_ke_riwayat: bulat(pick.maksKemiripan) };

    detail.alasan = susunAlasan(pick.tipe, detail);
    detail.alasan_tambahan = detail.selera_cocok.length
      ? `Kamu suka produk ${detail.selera_cocok[0].label.toLowerCase()} (${detail.selera_cocok[0].persen}% riwayatmu).`
      : null;
    detail.sinyal = {
      riwayat: detail.produk_dasar ? { produk: detail.produk_dasar.nama, relasi: detail.produk_dasar.relasi } : null,
      kemiripan_konten: detail.kemiripan,
      co_purchase: detail.co_purchase ? detail.co_purchase.confidence : null,
      model: rank ? { rank: rank.rank, skor: rank.skor, strategi: rank.strategi } : null,
    };
    return { product_id: pick.id, detail };
  });
  return { slots, profil };
}

/**
 * Menempelkan score_details.slot pada baris rekomendasi yang terpilih.
 * data  = { produk, penjualan, keranjang } (kontrak rekomendasi_data_latih)
 * hasil = keluaran hitungRekomendasi()
 */
export function terapkanSlot(data, hasil, opsi = {}) {
  const cfg = { ...KONFIGURASI_SLOT, ...opsi };
  const base = bangunKonteks(data);
  const indexOf = new Map(base.products.map((p, i) => [p.id, i]));
  const kemiripan = buatPenghitungKemiripan(base.products, base.featureSet);
  const coPurchase = hitungCoPurchase(data.penjualan, new Set(base.products.map((p) => p.id)));
  const ctx = { ...base, cfg, indexOf, kemiripan, coPurchase };

  const rankByUser = new Map();
  for (const row of hasil.rows) {
    if (!rankByUser.has(row.user_id)) rankByUser.set(row.user_id, new Map());
    rankByUser.get(row.user_id).set(row.product_id, row);
  }
  const pilihanPerUser = new Map();
  const ringkasan = { serupa: 0, co_purchase: 0, fallback: 0, eksplorasi: 0, user_dengan_slot_kurang: 0 };
  for (const userId of hasil.user_ids) {
    const { slots } = susunSlotUser(ctx, userId, base.byUser.get(userId) || [], rankByUser.get(userId) || new Map());
    pilihanPerUser.set(userId, slots);
    for (const s of slots) ringkasan[s.detail.tipe] += 1;
    if (slots.length < cfg.total) ringkasan.user_dengan_slot_kurang += 1;
  }
  const rows = hasil.rows.map((row) => {
    const slot = pilihanPerUser.get(row.user_id)?.find((s) => s.product_id === row.product_id);
    if (!slot) return row;
    return { ...row, score_details: { ...row.score_details, slot: slot.detail } };
  });
  return {
    ...hasil,
    rows,
    ringkasan: { ...hasil.ringkasan, slot: ringkasan, co_purchase: {
      pesanan: coPurchase.jumlahPesanan, pesanan_multi_item: coPurchase.jumlahPesananMultiItem } },
  };
}
