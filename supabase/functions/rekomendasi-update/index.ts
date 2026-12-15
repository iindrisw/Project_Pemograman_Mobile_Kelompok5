// Chikara Bake — recompute recommendations for one customer after checkout,
// or for all relevant users from the Admin Dashboard.
import { createClient } from "npm:@supabase/supabase-js@2";
import { hitungRekomendasi, MODEL_VERSION } from "../_shared/recommender_model.js";
import { terapkanSlot } from "../_shared/recommender_slots.js";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

function safeError(error: unknown): string {
  if (error instanceof Error) return error.message.slice(0, 500);
  return String(error ?? "Unknown error").slice(0, 500);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (request.method !== "POST") return json(405, { ok: false, error: "Method not allowed" });

  const authorization = request.headers.get("Authorization") ?? "";
  const jwt = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json(401, { ok: false, error: "Sesi login diperlukan." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(500, { ok: false, error: "Konfigurasi server Supabase belum lengkap." });
  }

  let scope: "user" | "all" = "user";
  let runId: string | null = null;
  let source: "checkout" | "admin" = "checkout";
  const adminDb = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const authDb = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: authData, error: authError } = await authDb.auth.getUser(jwt);
    if (authError || !authData?.user) return json(401, { ok: false, error: "Sesi login tidak valid." });
    const callerId = authData.user.id;

    let body: Record<string, unknown> = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    scope = body.scope === "all" ? "all" : "user";

    if (scope === "all") {
      source = "admin";
      const { data: profile, error: profileError } = await adminDb
        .from("profiles")
        .select("role")
        .eq("id", callerId)
        .maybeSingle();
      if (profileError) throw new Error(`Gagal memvalidasi role Admin: ${profileError.message}`);
      if (String(profile?.role ?? "").toLowerCase() !== "admin") {
        return json(403, { ok: false, error: "Hanya Admin yang dapat memperbarui rekomendasi semua pengguna." });
      }
      // Honor the project's existing permission helper as a second authorization gate.
      // The role check above remains mandatory even if this RPC is later changed.
      const { data: trainingPermission, error: permissionError } = await authDb.rpc("boleh_latih_rekomendasi");
      if (permissionError) {
        throw new Error(`Gagal memvalidasi izin pelatihan: ${permissionError.message}`);
      }
      const permissionGranted = trainingPermission === true
        || trainingPermission?.boleh_latih_rekomendasi === true
        || (Array.isArray(trainingPermission)
          && trainingPermission.some((item) => item?.boleh_latih_rekomendasi === true));
      if (!permissionGranted) {
        return json(403, { ok: false, error: "Akun tidak memiliki izin menjalankan pelatihan rekomendasi." });
      }
    }

    const { data: createdRun, error: runError } = await adminDb.rpc("rekomendasi_mulai_run", {
      p_trigger_source: source,
      p_actor: source === "admin" ? callerId : null,
      p_model_version: MODEL_VERSION,
    });
    if (runError) throw new Error(`Tidak dapat mencatat proses rekomendasi: ${runError.message}`);
    runId = String(createdRun);

    const { data: trainingData, error: dataError } = await adminDb.rpc("rekomendasi_data_latih");
    if (dataError) throw new Error(`Gagal mengambil data pelatihan: ${dataError.message}`);
    if (!trainingData || !Array.isArray(trainingData.produk)) {
      throw new Error("Format data_latih dari database tidak sesuai kontrak Tahap 3C.");
    }

    const trainingInput = {
      produk: trainingData.produk,
      penjualan: Array.isArray(trainingData.penjualan) ? trainingData.penjualan : [],
      keranjang: Array.isArray(trainingData.keranjang) ? trainingData.keranjang : [],
    };
    // Ranking model tidak diubah; lapisan slot menambahkan score_details.slot
    // (tipe slot, alasan, kemiripan, sinyal) pada baris yang terpilih.
    const result = terapkanSlot(trainingInput, hitungRekomendasi(trainingInput));

    const userIds = scope === "all" ? result.user_ids : [callerId];
    const selectedRows = scope === "all"
      ? result.rows
      : result.rows.filter((row) => row.user_id === callerId);

    const { data: insertedCount, error: saveError } = await adminDb.rpc("rekomendasi_simpan_hasil", {
      p_user_ids: userIds,
      p_rows: selectedRows,
      p_run_id: runId,
      p_model_version: MODEL_VERSION,
    });
    if (saveError) throw new Error(`Gagal menyimpan hasil rekomendasi: ${saveError.message}`);

    const processed = scope === "all" ? userIds.length : 1;
    const succeeded = processed;
    const { error: finishError } = await adminDb.rpc("rekomendasi_selesaikan_run", {
      p_run_id: runId,
      p_status: "success",
      p_users_processed: processed,
      p_users_succeeded: succeeded,
      p_users_failed: 0,
      p_recommendations_generated: Number(insertedCount ?? selectedRows.length),
      p_evaluation: {
        status: "not_evaluated_during_update",
        note: "Metrik akademik dihitung melalui train.py, bukan dari update produksi.",
      },
      p_error_details: null,
    });
    if (finishError) throw new Error(`Hasil tersimpan tetapi pencatatan akhir gagal: ${finishError.message}`);

    return json(200, {
      ok: true,
      scope,
      run_id: runId,
      users_processed: processed,
      recommendations_generated: Number(insertedCount ?? selectedRows.length),
      model_version: MODEL_VERSION,
      summary: result.ringkasan,
      note: scope === "user" && selectedRows.length === 0
        ? "Tidak ada riwayat produk; rekomendasi personal belum dibuat."
        : undefined,
    });
  } catch (error) {
    const message = safeError(error);
    if (runId) {
      try {
        await adminDb.rpc("rekomendasi_selesaikan_run", {
          p_run_id: runId,
          p_status: "failed",
          p_users_processed: scope === "all" ? 0 : 1,
          p_users_succeeded: 0,
          p_users_failed: 1,
          p_recommendations_generated: 0,
          p_evaluation: null,
          p_error_details: { message },
        });
      } catch {
        // Pencatatan gagal tidak boleh menutupi error asli.
      }
    }
    // Checkout must never depend on this function's success. The caller should also catch errors.
    if (source === "checkout") {
      return json(200, { ok: false, non_blocking: true, error: message, run_id: runId });
    }
    return json(500, { ok: false, error: message, run_id: runId });
  }
});
