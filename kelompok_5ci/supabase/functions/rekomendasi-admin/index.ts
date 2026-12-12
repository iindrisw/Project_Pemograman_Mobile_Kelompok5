// Baca-saja, khusus admin.
import { createClient } from "npm:@supabase/supabase-js@2";
import { MODEL_VERSION } from "../_shared/recommender_model.js";
import { profilSeleraUser, ringkasRiwayat } from "../_shared/recommender_slots.js";

const TABEL = "rekomendasi";
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json(405, { error: "Method not allowed" });
  try {
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth, error: authError } = await db.auth.getUser(jwt);
    if (authError || !auth?.user) return json(401, { error: "Sesi login tidak valid." });
    const { data: me, error: meError } = await db.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
    if (meError) throw meError;
    if (String(me?.role ?? "").toLowerCase() !== "admin") return json(403, { error: "Khusus Admin." });

    const semua = async (tabel: string, kunci: string[]) => {
      const out: any[] = [];
      for (let dari = 0; ; dari += 1000) {
        let q: any = db.from(tabel).select("*");
        for (const k of kunci) q = q.order(k);
        const { data, error } = await q.range(dari, dari + 999);
        if (error) throw new Error(`${tabel}: ${error.message}`);
        out.push(...data);
        if (data.length < 1000) return out;
      }
    };
    const [profiles, rows, latih] = await Promise.all([
      semua("profiles", ["id"]),
      semua(TABEL, ["user_id", "product_id"]),
      db.rpc("rekomendasi_data_latih"),
    ]);
    if (latih.error) throw latih.error;
    const data = latih.data;
    const body = await req.json().catch(() => ({}));

    if (body.userId) {
      const milik = rows.filter((r) => r.user_id === body.userId);
      return json(200, {
        riwayat: ringkasRiwayat(data, body.userId),
        profil: profilSeleraUser(data, body.userId),
        slots: milik.filter((r) => r.score_details?.slot)
          .map((r) => r.score_details.slot && { product_id: String(r.product_id), ...r.score_details.slot })
          .sort((a, b) => a.posisi - b.posisi),
        adaBaris: milik.length,
      });
    }

    // Waktu terbaru dari baris hasil (nama kolom waktu yang umum).
    const waktu = rows.map((r) => r.updated_at ?? r.diperbarui_pada ?? r.created_at ?? r.dibuat_pada)
      .filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a));
    return json(200, {
      ringkasan: {
        produk: data.produk.length,
        user: profiles.length,
        baris: rows.length,
        slot: rows.filter((r) => r.score_details?.slot).length,
        versi: [...new Set(rows.map((r) => r.model_version).filter(Boolean))].join(", ") || null,
        versiServer: MODEL_VERSION,
        diperbarui: waktu[0] ?? null,
        pembelian: data.penjualan.length,
        keranjang: data.keranjang.length,
        adaNomorPesanan: data.penjualan.some((p: any) => p.nomor_pesanan),
      },
      users: profiles.map((p) => {
        const beli = data.penjualan.filter((x: any) => x.user_id === p.id).length;
        const cart = data.keranjang.filter((x: any) => x.user_id === p.id).length;
        return { id: p.id, nama: p.username || p.full_name || p.nama || p.id.slice(0, 8), role: p.role, beli, cart };
      }).sort((a, b) => b.beli + b.cart - a.beli - a.cart),
    });
  } catch (e) {
    return json(500, { error: String((e as any)?.message ?? e).slice(0, 300) });
  }
});
