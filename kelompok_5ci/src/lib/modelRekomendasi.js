/*
  Hybrid recommender (collaborative + content) dalam JavaScript murni, tanpa dependensi.
  - Sinyal perilaku : keranjang (bobot 1) + pesanan (bobot 3), dijumlah per (user, produk).
  - Sinyal konten   : TF-IDF nama + deskripsi, ditambah one-hot kategori.
  - Model           : BPR dengan embedding.
                        vektor item = E[i] + F[i] @ W   <- bagian hybrid
                        skor(u, i)  = P[u] . vektor_item(i) + b[i]
  - Penyusun slot   : mengisi 6 slot -> 4 produk serupa, 1 sering dibeli bersama, 1 eksplorasi,
                        lengkap dengan score_details.slot ({ posisi, tipe, alasan }).
*/

const W_BELI = 3.0;
const W_KERANJANG = 1.0;
const STOP = new Set(
  'dan yang di ke dari the and with for a an of in on to is are dengan untuk atau'.split(' '),
);

function buatRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------ 1. Data ------------------------------ */

function bangunInteraksi(iMap, penjualan, keranjang) {
  const peta = new Map(); // "user|produk" -> { user, produk, jumlah, n, terakhir }
  const ambil = (user, produk) => {
    const k = `${user}\u0001${produk}`;
    if (!peta.has(k)) peta.set(k, { user, produk, jumlah: 0, n: 0, terakhir: 0 });
    return peta.get(k);
  };

  for (const r of penjualan || []) {
    const p = String(r.product_id);
    if (!r.user_id || !iMap.has(p)) continue;
    const x = ambil(String(r.user_id), p);
    x.jumlah += Math.max(1, Number(r.jumlah) || 1);
    const ts = Date.parse(r.created_at || '') || 0;
    if (ts >= x.terakhir) x.terakhir = ts;
  }
  for (const r of keranjang || []) {
    const p = String(r.product_id);
    if (r.aksi !== 'tambah' || !r.user_id || !iMap.has(p)) continue;
    const x = ambil(String(r.user_id), p);
    x.n += 1;
    const ts = Date.parse(r.created_at || '') || 0;
    if (ts >= x.terakhir) x.terakhir = ts;
  }

  const hasil = [];
  for (const x of peta.values()) {
    let w = 0;
    if (x.jumlah > 0) w += W_BELI * (1 + Math.log(x.jumlah));
    if (x.n > 0) w += W_KERANJANG * (1 + Math.log(x.n));
    hasil.push({
      user: x.user,
      produk: x.produk,
      w,
      beli: x.jumlah > 0,
      jumlah: x.jumlah,
      terakhir: x.terakhir,
    });
  }
  return hasil;
}

function l2(v) {
  let s = 0;
  for (let k = 0; k < v.length; k++) s += v[k] * v[k];
  const d = Math.max(Math.sqrt(s), 1e-12);
  for (let k = 0; k < v.length; k++) v[k] /= d;
  return v;
}

// TF-IDF (nama + deskripsi) + one-hot kategori. Mengembalikan { Fsp, D, denseRows }.
function fiturKonten(produk) {
  const docs = produk.map((p) =>
    (`${p.nama ?? ''} ${p.deskripsi ?? ''}`.toLowerCase().match(/[a-z0-9]+/g) || [])
      .filter((k) => k.length > 2 && !STOP.has(k)),
  );
  const kata = [...new Set(docs.flat())].sort();
  const vocab = new Map(kata.map((k, n) => [k, n]));
  const N = docs.length;
  const V = vocab.size;
  const kat = [...new Set(produk.map((p) => String(p.kategori ?? '').toLowerCase()))].sort();
  const D = V + kat.length;

  const df = new Float64Array(V);
  docs.forEach((d) => new Set(d).forEach((k) => { df[vocab.get(k)] += 1; }));

  const denseRows = [];
  const Fsp = docs.map((d, n) => {
    const teks = new Float64Array(V);
    d.forEach((k) => { teks[vocab.get(k)] += 1; });
    for (let j = 0; j < V; j++) teks[j] *= Math.log((1 + N) / (1 + df[j])) + 1;
    l2(teks);
    const row = new Float64Array(D);
    row.set(teks, 0);
    const katIdx = kat.indexOf(String(produk[n].kategori ?? '').toLowerCase());
    if (katIdx >= 0) row[V + katIdx] = 1;
    l2(row);
    denseRows.push(row);

    const idx = [];
    const val = [];
    for (let j = 0; j < D; j++) if (row[j] !== 0) { idx.push(j); val.push(row[j]); }
    return { idx: Int32Array.from(idx), val: Float64Array.from(val) };
  });

  return { Fsp, D, denseRows };
}

function kosinus(a, b) {
  let dot = 0;
  for (let k = 0; k < a.length; k++) dot += a[k] * b[k];
  return dot;
}

/* ------------------------------ 2. Model ------------------------------ */

function latihBPR({ nUsers, nItems, Fsp, D, u, i, w, dim, reg, lr, epochs, batch, seed }) {
  const rand = buatRng(seed);
  const randn = () => {
    let a = 0;
    while (a === 0) a = rand();
    return Math.sqrt(-2 * Math.log(a)) * Math.cos(2 * Math.PI * rand());
  };
  const acak = (n) => {
    const a = new Float64Array(n);
    for (let k = 0; k < n; k++) a[k] = 0.1 * randn();
    return a;
  };

  const P = acak(nUsers * dim);
  const E = acak(nItems * dim);
  const W = acak(D * dim);
  const b = new Float64Array(nItems);
  const params = { P, E, b, W };
  const m = {};
  const v = {};
  for (const k of Object.keys(params)) {
    m[k] = new Float64Array(params[k].length);
    v[k] = new Float64Array(params[k].length);
  }
  let langkah = 0;

  const seen = new Uint8Array(nUsers * nItems);
  for (let k = 0; k < u.length; k++) seen[u[k] * nItems + i[k]] = 1;
  const warm = Int32Array.from(new Set(i)).sort();

  const cum = new Float64Array(w.length);
  let tot = 0;
  for (let k = 0; k < w.length; k++) { tot += w[k]; cum[k] = tot; }
  const pilih = () => {
    const r = rand() * tot;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] < r) lo = mid + 1; else hi = mid;
    }
    return lo;
  };

  const nSamp = Math.max(u.length, 2048);
  const uu = new Int32Array(nSamp);
  const ii = new Int32Array(nSamp);
  const jj = new Int32Array(nSamp);
  const Q = new Float64Array(nItems * dim);
  const gP = new Float64Array(P.length);
  const gE = new Float64Array(E.length);
  const gW = new Float64Array(W.length);
  const gb = new Float64Array(nItems);
  const gQ = new Float64Array(E.length);
  const grads = { P: gP, E: gE, b: gb, W: gW };

  const hitungQ = () => {
    for (let it = 0; it < nItems; it++) {
      for (let d = 0; d < dim; d++) Q[it * dim + d] = E[it * dim + d];
      const { idx, val } = Fsp[it];
      for (let t = 0; t < idx.length; t++) {
        const f = idx[t] * dim;
        const x = val[t];
        for (let d = 0; d < dim; d++) Q[it * dim + d] += x * W[f + d];
      }
    }
  };

  for (let ep = 0; ep < epochs; ep++) {
    for (let s = 0; s < nSamp; s++) {
      const k = pilih();
      uu[s] = u[k];
      ii[s] = i[k];
      let j = warm[Math.floor(rand() * warm.length)];
      for (let r = 0; r < 5 && seen[uu[s] * nItems + j]; r++) {
        j = warm[Math.floor(rand() * warm.length)];
      }
      jj[s] = j;
    }

    for (let s0 = 0; s0 < nSamp; s0 += batch) {
      const bs = Math.min(batch, nSamp - s0);
      hitungQ();
      gP.fill(0); gE.fill(0); gW.fill(0); gb.fill(0); gQ.fill(0);

      for (let k = 0; k < bs; k++) {
        const ub = uu[s0 + k] * dim;
        const ib = ii[s0 + k];
        const jb = jj[s0 + k];
        const pi = ib * dim;
        const pj = jb * dim;
        let x = b[ib] - b[jb];
        for (let d = 0; d < dim; d++) x += (Q[pi + d] - Q[pj + d]) * P[ub + d];
        const g = 1 / (1 + Math.exp(Math.min(30, Math.max(-30, x))));
        const c = g / bs;
        for (let d = 0; d < dim; d++) {
          const pu = P[ub + d];
          const diff = Q[pi + d] - Q[pj + d];
          gP[ub + d] += -c * diff + (reg * pu) / bs;
          gQ[pi + d] += -c * pu;
          gQ[pj + d] += c * pu;
          gE[pi + d] += -c * pu + (reg * E[pi + d]) / bs;
          gE[pj + d] += c * pu + (reg * E[pj + d]) / bs;
        }
        gb[ib] -= c;
        gb[jb] += c;
      }

      for (let it = 0; it < nItems; it++) {
        const { idx, val } = Fsp[it];
        for (let t = 0; t < idx.length; t++) {
          const f = idx[t] * dim;
          const x = val[t];
          for (let d = 0; d < dim; d++) gW[f + d] += x * gQ[it * dim + d];
        }
      }
      for (let q = 0; q < W.length; q++) gW[q] += (reg * W[q]) / bs;

      langkah += 1;
      const c1 = 1 - Math.pow(0.9, langkah);
      const c2 = 1 - Math.pow(0.999, langkah);
      for (const key of Object.keys(params)) {
        const p = params[key];
        const gr = grads[key];
        const mk = m[key];
        const vk = v[key];
        for (let q = 0; q < p.length; q++) {
          mk[q] = 0.9 * mk[q] + 0.1 * gr[q];
          vk[q] = 0.999 * vk[q] + 0.001 * gr[q] * gr[q];
          p[q] -= (lr * (mk[q] / c1)) / (Math.sqrt(vk[q] / c2) + 1e-8);
        }
      }
    }
  }

  const adaWarm = new Set(warm);
  const biasWarm = Array.from(warm, (it) => b[it]).sort((x, y) => x - y);
  const median = biasWarm.length % 2
    ? biasWarm[(biasWarm.length - 1) / 2]
    : (biasWarm[biasWarm.length / 2 - 1] + biasWarm[biasWarm.length / 2]) / 2;
  for (let it = 0; it < nItems; it++) {
    if (!adaWarm.has(it)) {
      for (let d = 0; d < dim; d++) E[it * dim + d] = 0;
      b[it] = median;
    }
  }
  hitungQ();
  return { P, Q, b, dim, seen };
}

/* ------------------------------ 3. Slot & Alasan ------------------------------ */

function susunEnamSlot({
  uIdx,
  userId,
  produk,
  iMap,
  inter,
  penjualan,
  skorItem,
  denseRows,
}) {
  const nItems = produk.length;
  const userInter = inter.filter((x) => x.user === userId);
  const riwayatUrut = [...userInter].sort((a, b) => (b.terakhir - a.terakhir) || (b.w - a.w));
  const refIdx = riwayatUrut.length > 0 ? iMap.get(riwayatUrut[0].produk) : -1;
  const refProduk = refIdx >= 0 ? produk[refIdx] : null;

  // Hitung co-occurrence: produk lain yang muncul di nomor_pesanan atau user yang sama
  const coCount = new Float64Array(nItems);
  const pesananUser = new Set(
    (penjualan || [])
      .filter((r) => String(r.user_id) === userId && r.nomor_pesanan)
      .map((r) => String(r.nomor_pesanan)),
  );
  if (pesananUser.size > 0) {
    for (const r of penjualan || []) {
      if (pesananUser.has(String(r.nomor_pesanan))) {
        const idx = iMap.get(String(r.product_id));
        if (idx != null) coCount[idx] += Math.max(1, Number(r.jumlah) || 1);
      }
    }
  }
  const userProdukSet = new Set(userInter.map((x) => iMap.get(x.produk)).filter((v) => v != null));
  for (const x of inter) {
    const idx = iMap.get(x.produk);
    if (idx != null && userProdukSet.has(idx)) coCount[idx] += x.w * 0.25;
  }

  const terpakai = new Set();
  const slotHasil = [];

  const ambilTerbaik = (predikat, buatAlasan, tipe) => {
    let terbaik = -1;
    let nilaiTerbaik = -Infinity;
    for (let it = 0; it < nItems; it++) {
      if (terpakai.has(it)) continue;
      if (predikat && !predikat(it)) continue;
      const nilai = predikat ? predikat(it, true) : skorItem[it];
      if (nilai > nilaiTerbaik) {
        nilaiTerbaik = nilai;
        terbaik = it;
      }
    }
    if (terbaik < 0) {
      for (let it = 0; it < nItems; it++) {
        if (!terpakai.has(it) && skorItem[it] > nilaiTerbaik) {
          nilaiTerbaik = skorItem[it];
          terbaik = it;
        }
      }
    }
    if (terbaik >= 0) {
      terpakai.add(terbaik);
      slotHasil.push({
        it: terbaik,
        tipe,
        alasan: buatAlasan(terbaik),
      });
    }
  };

  // Slot 1-4: 4 produk serupa dengan riwayat/produk referensi user
  for (let s = 0; s < 4; s++) {
    ambilTerbaik(
      (it, ambilSkor) => {
        const sim = refIdx >= 0 ? kosinus(denseRows[refIdx], denseRows[it]) : 0;
        return ambilSkor ? skorItem[it] + sim * 2.5 : true;
      },
      (it) => {
        const namaItem = produk[it]?.nama || 'produk ini';
        if (refProduk) {
          return `Mirip ${refProduk.nama} dari riwayatmu (${namaItem}).`;
        }
        return `Cocok dengan selera kategori ${produk[it]?.kategori || 'menu pilihan'}.`;
      },
      'serupa',
    );
  }

  // Slot 5: 1 sering dibeli bersama
  ambilTerbaik(
    (it, ambilSkor) => (ambilSkor ? coCount[it] * 10 + skorItem[it] : true),
    (it) => {
      if (refProduk && refProduk.id !== produk[it]?.id) {
        return `Sering dipesan beriringan dengan ${refProduk.nama}.`;
      }
      return 'Sering dibeli bersama menu favorit pelanggan.';
    },
    'sering_dibeli_bersama',
  );

  // Slot 6: 1 eksplorasi (produk yang belum pernah disentuh user / kategori berbeda)
  ambilTerbaik(
    (it, ambilSkor) => {
      const belumDisentuh = !userProdukSet.has(it) ? 1.5 : 0;
      return ambilSkor ? belumDisentuh + skorItem[it] * 0.5 : true;
    },
    (it) => `Eksplorasi rasa baru: ${produk[it]?.nama || 'menu pilihan'} untuk variasi.`,
    'eksplorasi',
  );

  // Pastikan genap 6 slot jika jumlah produk mencukupi
  while (slotHasil.length < Math.min(6, nItems)) {
    ambilTerbaik(
      null,
      (it) => `Pilihan menu ${produk[it]?.nama || ''} yang sesuai profilmu.`,
      'serupa',
    );
  }

  return slotHasil.slice(0, 6).map((entry, idx) => ({
    user_id: userId,
    product_id: String(produk[entry.it].id),
    rank: idx + 1,
    skor: Math.round(skorItem[entry.it] * 1e6) / 1e6,
    strategi: 'hybrid',
    score_details: {
      slot: {
        posisi: idx + 1,
        tipe: entry.tipe,
        alasan: entry.alasan,
      },
    },
  }));
}

/* ------------------------------ 3. Pintu masuk ------------------------------ */

export function hitungRekomendasi(data, opsi = {}) {
  const { dim = 16, reg = 0.05, lr = 0.02, epochs = 60, topN = 10, seed = 0 } = opsi;
  const produk = data.produk || [];
  if (produk.length === 0) throw new Error('Belum ada produk.');

  const items = produk.map((p) => String(p.id));
  const iMap = new Map(items.map((id, n) => [id, n]));
  const inter = bangunInteraksi(iMap, data.penjualan, data.keranjang);
  if (inter.length === 0) throw new Error('Belum ada riwayat keranjang atau pesanan.');

  const userIds = [...new Set(inter.map((x) => x.user))].sort();
  const uMap = new Map(userIds.map((id, n) => [id, n]));
  const u = Int32Array.from(inter, (x) => uMap.get(x.user));
  const i = Int32Array.from(inter, (x) => iMap.get(x.produk));
  const w = Float64Array.from(inter, (x) => x.w);
  const { Fsp, D, denseRows } = fiturKonten(produk);
  const nUsers = userIds.length;
  const nItems = items.length;

  const model = latihBPR({
    nUsers, nItems, Fsp, D, u, i, w, dim, reg, lr, epochs, batch: 256, seed,
  });

  const rows = [];
  for (let uIdx = 0; uIdx < nUsers; uIdx++) {
    const userId = userIds[uIdx];
    const skorItem = new Float64Array(nItems);
    const kandidat = [];

    for (let it = 0; it < nItems; it++) {
      let s = model.b[it];
      for (let d = 0; d < dim; d++) s += model.P[uIdx * dim + d] * model.Q[it * dim + d];
      if (!Number.isFinite(s)) s = -999;
      skorItem[it] = s;
      kandidat.push([it, s]);
    }

    const slotRows = susunEnamSlot({
      uIdx,
      userId,
      produk,
      iMap,
      inter,
      penjualan: data.penjualan,
      skorItem,
      denseRows,
    });

    const produkDiSlot = new Set(slotRows.map((r) => r.product_id));
    kandidat.sort((a, c) => c[1] - a[1]);

    const extraRows = [];
    for (const [it, s] of kandidat) {
      const pid = items[it];
      if (produkDiSlot.has(pid)) continue;
      extraRows.push({
        user_id: userId,
        product_id: pid,
        rank: slotRows.length + extraRows.length + 1,
        skor: Math.round(s * 1e6) / 1e6,
        strategi: 'hybrid',
      });
      if (slotRows.length + extraRows.length >= topN) break;
    }

    rows.push(...slotRows, ...extraRows);
  }

  return {
    rows,
    ringkasan: {
      nUser: nUsers,
      nProduk: nItems,
      nInteraksi: inter.length,
      nPembelian: inter.filter((x) => x.beli).length,
      nBaris: rows.length,
    },
  };
}