import { supabase } from './supabase';

/*
  Catat "tambah ke keranjang" ke tabel keranjang_log.
  Dipanggil CartContext sekali untuk setiap aksi tambah yang berhasil.
  Pengurangan jumlah tidak dicatat dan kegagalan logging tidak mengganggu belanja.
*/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function catatKeranjang(productId) {
  const id = String(productId ?? '');
  if (!UUID_RE.test(id)) return;

  supabase.auth
    .getSession()
    .then(({ data }) => {
      const userId = data?.session?.user?.id;
      if (!userId) return null;
      return supabase.from('keranjang_log').insert({
        user_id: userId,
        product_id: id,
        aksi: 'tambah',
      });
    })
    .then((result) => {
      if (result?.error && typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[keranjang_log] gagal mencatat:', result.error.message);
      }
    })
    .catch(() => {});
}

function pesanError(error, fallback) {
  return error?.message ? String(error.message) : fallback;
}

/** Penyebab asli kegagalan Edge Function: status HTTP atau error jaringan, plus alamat tujuan. */
async function detailError(error) {
  const ctx = error?.context;
  const tujuan = `${supabase.functionsUrl}/rekomendasi-update`;
  if (ctx?.status) {
    const body = await ctx.json().catch(() => null);
    return `HTTP ${ctx.status}: ${body?.error || body?.message || error.message}\n${tujuan}`;
  }
  return `${error?.message} (${ctx?.message || 'tanpa detail'})\n${tujuan}`;
}

function stokTersedia(product) {
  const rawStock = product?.stok ?? product?.stock ?? product?.jumlah_stok;
  return rawStock !== undefined && rawStock !== null && Number(rawStock) > 0;
}

/**
 * Memicu Edge Function baru setelah transaksi checkout sukses.
 * Fungsi ini sengaja non-blocking: selalu mengembalikan objek hasil dan tidak
 * melempar error ke handler pembayaran.
 */
export async function perbaruiRekomendasiSaya() {
  try {
    const { data, error } = await supabase.functions.invoke('rekomendasi-update', {
      body: { scope: 'user' },
    });
    if (error) {
      return {
        ok: false,
        non_blocking: true,
        error: pesanError(error, 'Update rekomendasi gagal.'),
      };
    }
    return data || { ok: false, non_blocking: true, error: 'Server tidak mengembalikan hasil.' };
  } catch (error) {
    return {
      ok: false,
      non_blocking: true,
      error: pesanError(error, 'Update rekomendasi gagal.'),
    };
  }
}

/**
 * Meminta Edge Function memperbarui seluruh user. Otorisasi Admin tetap
 * divalidasi di server (profiles.role dan boleh_latih_rekomendasi()).
 */
export async function perbaruiRekomendasiSemuaUser() {
  try {
    const { data, error } = await supabase.functions.invoke('rekomendasi-update', {
      body: { scope: 'all' },
    });
    if (error) return { ok: false, error: await detailError(error) };
    return data || { ok: false, error: 'Server tidak mengembalikan hasil.' };
  } catch (error) {
    return { ok: false, error: pesanError(error, 'Update seluruh rekomendasi gagal.') };
  }
}

/**
 * Ambil data dua section Home dari sumber yang benar:
 * - Favoritmu: RPC favorit_saya() (penjualan), stok > 0, maksimal 6.
 * - Recommended: ranking AI tersimpan, stok > 0, tanpa item Favoritmu, maksimal 8.
 * - User baru: terdeteksi bila belum punya interaksi keranjang maupun pembelian.
 *
 * Harga tidak dibaca untuk scoring. Data products di sini hanya dipakai untuk
 * memeriksa stok; tampilan memakai object produk yang sudah dimuat HomeScreen.
 */
export async function ambilDataHomeRekomendasi() {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError) throw new Error(pesanError(authError, 'Gagal memeriksa sesi pengguna.'));
  const userId = authData?.user?.id;
  if (!userId) {
    return { favoriteIds: [], recommendedIds: [], hasHistory: false, isNewUser: false };
  }

  const [favoriteResult, recommendationResult, purchasesResult, cartResult] = await Promise.all([
    supabase.rpc('favorit_saya', { batas: 50 }),
    supabase
      .from('rekomendasi')
      .select('product_id, rank, skor, strategi, score_details, model_version, updated_at')
      .eq('user_id', userId)
      .order('rank', { ascending: true }),
    supabase
      .from('penjualan')
      .select('product_id', { count: 'exact', head: true })
      .eq('user_id', userId),
    supabase
      .from('keranjang_log')
      .select('product_id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('aksi', 'tambah'),
  ]);

  if (favoriteResult.error) throw new Error(pesanError(favoriteResult.error, 'Gagal mengambil Favoritmu.'));
  if (recommendationResult.error) throw new Error(pesanError(recommendationResult.error, 'Gagal mengambil rekomendasi personal.'));
  if (purchasesResult.error) throw new Error(pesanError(purchasesResult.error, 'Gagal memeriksa riwayat pembelian.'));
  if (cartResult.error) throw new Error(pesanError(cartResult.error, 'Gagal memeriksa riwayat keranjang.'));

  const hasHistory = Number(purchasesResult.count || 0) > 0 || Number(cartResult.count || 0) > 0;
  const favoriteRows = favoriteResult.data || [];
  const recommendationRows = recommendationResult.data || [];
  const candidateIds = [...new Set([
    ...favoriteRows.map((row) => String(row.product_id)),
    ...recommendationRows.map((row) => String(row.product_id)),
  ])];

  let inStockIds = new Set();
  if (candidateIds.length) {
    const { data: stockRows, error: stockError } = await supabase
      .from('products')
      .select('*')
      .in('id', candidateIds);
    if (stockError) throw new Error(pesanError(stockError, 'Gagal memeriksa stok produk rekomendasi.'));
    inStockIds = new Set(
      (stockRows || [])
        .filter(stokTersedia)
        .map((product) => String(product.id)),
    );
  }

  // Ambil paling banyak enam yang tersedia dari urutan favorit hasil RPC.
  const favoriteIds = favoriteRows
    .map((row) => String(row.product_id))
    .filter((id) => inStockIds.has(id))
    .slice(0, 6);
  const favoriteSet = new Set(favoriteIds);

  // Jangan membuang item yang pernah dibeli/masuk keranjang; hanya hilangkan
  // item Favoritmu agar dua section tidak menampilkan produk yang sama.
  const recommendedIds = recommendationRows
    .map((row) => String(row.product_id))
    .filter((id) => inStockIds.has(id) && !favoriteSet.has(id))
    .slice(0, 8);

  return {
    favoriteIds,
    recommendedIds,
    hasHistory,
    isNewUser: !hasHistory,
  };
}

/** Kompatibilitas untuk screen lama yang masih hanya membutuhkan ID ranking AI. */
export async function ambilIdRekomendasi(batas = 6) {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return [];

  const { data, error } = await supabase
    .from('rekomendasi')
    .select('product_id, rank')
    .eq('user_id', userId)
    .order('rank', { ascending: true })
    .limit(Math.max(1, Math.min(Number(batas) || 6, 100)));
  if (error) throw error;
  return (data || []).map((row) => String(row.product_id));
}

/**
 * Rekomendasi Home: hanya baris ber-slot, diurutkan menurut posisi slot.
 * Hasil lama tanpa data slot: pakai ranking teratas, tanpa alasan.
 */
export async function ambilRekomendasiSlot(batas = 6) {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (!userId) return [];

  const { data, error } = await supabase
    .from('rekomendasi')
    .select('product_id, rank, score_details')
    .eq('user_id', userId)
    .order('rank', { ascending: true });
  if (error) throw error;

  const semua = data || [];
  const berSlot = semua
    .filter((row) => row.score_details?.slot)
    .sort((a, b) => a.score_details.slot.posisi - b.score_details.slot.posisi);
  const dipakai = berSlot.length ? berSlot : semua;
  if (!dipakai.length) return [];

  const { data: produk, error: stokError } = await supabase
    .from('products')
    .select('*')
    .in('id', dipakai.map((row) => row.product_id));
  if (stokError) throw stokError;
  // Stok yang tidak diisi dianggap tersedia, sama seperti lapisan slot di server.
  const habis = new Set((produk || [])
    .filter((p) => (p.stok ?? p.stock ?? p.jumlah_stok) != null && !stokTersedia(p))
    .map((p) => String(p.id)));

  return dipakai
    .filter((row) => !habis.has(String(row.product_id)))
    .slice(0, batas)
    .map((row) => ({ id: String(row.product_id), alasan: row.score_details?.slot?.alasan || null }));
}

export { stokTersedia };
