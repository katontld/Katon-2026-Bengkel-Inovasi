// NutriSense Mango - Calibrate edge function
// Menghitung kalibrasi dari sampel berlabel user, lalu menyimpan ke table
// `calibration`. Dipanggil dashboard (browser) via insforge.functions.invoke().
// Endpoint: POST /functions/nutrisense-calibrate
//
// Body:
//   { "manggaId": <id opsional>, "modelType": "linear" | "bpnn" }
//   - manggaId ada  -> sampel di-scope ke mangga tsb, kalibrasi untuk mangga tsb.
//   - manggaId kosong -> global (legacy).
//   - linear: regresi Gauss-Jordan dihitung di edge function (instan).
//   - bpnn: forward ke Python trainer (InsForge Compute / Fly.io), simpan modelData.
// Response: { ok, mape, sampleCount, modelType }

import { createAdminClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

const NUM_FEATURES = 12;
const MIN_SAMPLES = NUM_FEATURES + 3; // 15

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// ---- Matriks helpers (port dari JS dashboard lama) ----
function transpose(A: number[][]): number[][] {
  return A[0].map((_, c) => A.map((row) => row[c]));
}
function matMul(A: number[][], B: number[][]): number[][] {
  const res: number[][] = [];
  for (let i = 0; i < A.length; i++) {
    res.push([]);
    for (let j = 0; j < B[0].length; j++) {
      let sum = 0;
      for (let k = 0; k < B.length; k++) sum += A[i][k] * B[k][j];
      res[i].push(sum);
    }
  }
  return res;
}
function matInverse(M: number[][]): number[][] {
  const n = M.length;
  const A = M.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(A[r][col]) > Math.abs(A[pivot][col])) pivot = r;
    }
    if (Math.abs(A[pivot][col]) < 1e-10) {
      throw new Error('Matrix singular - data kurang variatif, tambah sampel');
    }
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const div = A[col][col];
    for (let j = 0; j < 2 * n; j++) A[col][j] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      for (let j = 0; j < 2 * n; j++) A[r][j] -= factor * A[col][j];
    }
  }
  return A.map((row) => row.slice(n));
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ ok: false, error: 'method not allowed' }, 405);
  }

  // ---- Parse body ----
  let payload: any = {};
  try {
    payload = await req.json();
  } catch {
    // body kosong = legacy default (global, linear)
  }

  const modelType = payload.modelType === 'bpnn' ? 'bpnn' : 'linear';
  const manggaIdRaw = payload.manggaId;

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  // Validasi manggaId (kalau dikirim): harus ada
  let manggaId: number | null = null;
  if (manggaIdRaw !== undefined && manggaIdRaw !== null && manggaIdRaw !== 0 && manggaIdRaw !== '0') {
    manggaId = Number(manggaIdRaw);
    if (!Number.isInteger(manggaId) || manggaId <= 0) {
      return json({ ok: false, error: 'manggaId tidak valid' }, 400);
    }
    const { data: m, error: mErr } = await admin.database
      .from('mangga')
      .select('id')
      .eq('id', manggaId)
      .maybeSingle();
    if (mErr) {
      console.error('[calibrate] mangga check error:', mErr);
      return json({ ok: false, error: 'gagal validasi mangga' }, 500);
    }
    if (!m) {
      return json({ ok: false, error: 'mangga tidak ditemukan' }, 400);
    }
  }

  // Ambil satu nilai lab untuk mangga (atau global legacy), lalu pasangkan
  // ke semua sampel mentah scope tsb. Tiap mangga = satu hasil titrasi.
  if (!manggaId) {
    return json({ ok: false, error: 'kalibrasi global legacy sudah tidak didukung; pilih mangga' }, 400);
  }

  const { data: labData, error: labErr } = await admin.database
    .from('mangga')
    .select('vitc_lab')
    .eq('id', manggaId)
    .maybeSingle();

  if (labErr) {
    console.error('[calibrate] mangga lab select error:', labErr);
    return json({ ok: false, error: 'gagal ambil nilai lab' }, 500);
  }

  const vitcLab = labData?.vitc_lab;
  if (vitcLab === null || vitcLab === undefined || Number.isNaN(Number(vitcLab))) {
    return json({ ok: false, error: 'isi nilai vitamin C hasil lab untuk mangga ini dulu' }, 400);
  }

  let query = admin.database
    .from('samples')
    .select('nir_r,nir_s,nir_t,nir_u,nir_v,nir_w,color_r,color_g,color_b,color_c,temperature,humidity')
    .eq('mangga_id', manggaId);

  const { data: rawSamples, error: selErr } = await query;

  if (selErr) {
    console.error('[calibrate] select error:', selErr);
    return json({ ok: false, error: 'select failed' }, 500);
  }

  const minSamples = modelType === 'bpnn' ? 10 : MIN_SAMPLES;
  if (!rawSamples || rawSamples.length < minSamples) {
    return json({
      ok: false,
      error: `data mentah masih ${rawSamples?.length ?? 0}, minimal ${minSamples} sampel`,
    }, 400);
  }

  try {
    // Bangun X (tanpa kolom 1 untuk bpnn; linear pakai intercept bias) dan y
    const X: number[][] = rawSamples.map((s: any) => [
      s.nir_r, s.nir_s, s.nir_t, s.nir_u, s.nir_v, s.nir_w,
      s.color_r, s.color_g, s.color_b, s.color_c,
      s.temperature, s.humidity,
    ]);
    const y: number[] = rawSamples.map(() => Number(vitcLab));

    let result: { mape: number; coefficients?: number[]; intercept?: number; modelData?: unknown };

    if (modelType === 'bpnn') {
      // Forward ke Python trainer
      const trainerUrl = Deno.env.get('TRAINER_URL');
      const trainToken = Deno.env.get('TRAIN_SERVICE_TOKEN');
      if (!trainerUrl || !trainToken) {
        return json({ ok: false, error: 'server misconfigured: TRAINER_URL / TRAIN_SERVICE_TOKEN missing' }, 500);
      }
      let resp: Response;
      try {
        resp = await fetch(`${trainerUrl}/train`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Train-Token': trainToken },
          body: JSON.stringify({ X, y }),
        });
      } catch (e: any) {
        console.error('[calibrate] trainer fetch error:', e?.message ?? e);
        return json({ ok: false, error: 'trainer tidak dapat dihubungi' }, 502);
      }
      const trainerBody: any = await resp.json().catch(() => null);
      if (!resp.ok || !trainerBody || !trainerBody.modelData) {
        console.error('[calibrate] trainer response:', resp.status, JSON.stringify(trainerBody));
        return json({ ok: false, error: trainerBody?.detail ?? 'training BPNN gagal' }, 502);
      }
      result = {
        mape: Number(trainerBody.mape),
        modelData: trainerBody.modelData,
      };
    } else {
      // ---- Linear: normal equation via Gauss-Jordan ----
      const X1: number[][] = X.map((row) => [1, ...row]);
      const y1: number[][] = y.map((v) => [v]);

      const Xt = transpose(X1);
      const XtX = matMul(Xt, X1);
      const XtX_inv = matInverse(XtX);
      const Xty = matMul(Xt, y1);
      const beta = matMul(XtX_inv, Xty); // [intercept, w1..w12]

      const intercept = beta[0][0];
      const coefficients = beta.slice(1).map((r) => r[0]);

      // MAPE in-sample
      let totalPct = 0;
      X.forEach((f, idx) => {
        let pred = intercept;
        for (let i = 0; i < NUM_FEATURES; i++) pred += coefficients[i] * f[i];
        const actual = y[idx];
        totalPct += Math.abs((actual - pred) / actual) * 100;
      });
      const mape = totalPct / rawSamples.length;

      result = { mape, coefficients, intercept };
    }

    // Simpan pakai admin client
    const calibRow: Record<string, unknown> = {
      mape: result.mape,
      model_type: modelType,
    };
    if (manggaId) calibRow.mangga_id = manggaId;
    if (modelType === 'bpnn') {
      calibRow.model_data = result.modelData;
    } else {
      calibRow.coefficients = result.coefficients;
      calibRow.intercept = result.intercept;
    }

    const { error: insErr } = await admin.database.from('calibration').insert([calibRow]);
    if (insErr) {
      console.error('[calibrate] insert error:', insErr);
      return json({ ok: false, error: 'calibration insert failed' }, 500);
    }

    return json({ ok: true, mape: result.mape, sampleCount: rawSamples.length, modelType });
  } catch (e: any) {
    return json({ ok: false, error: e?.message ?? 'internal error' }, 400);
  }
}
