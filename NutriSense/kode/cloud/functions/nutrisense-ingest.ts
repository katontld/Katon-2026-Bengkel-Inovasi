// NutriSense Mango - Ingest edge function
// Satu-satunya pintu masuk ESP32 ke cloud. Auth via header X-Device-Token.
// Endpoint: POST /functions/nutrisense-ingest
//
// Body:
//   { "type": "samples",
//     "samples": [ { "f": [12 angka...], "ts": <epoch ms opsional>, "manggaId": <id opsional> }, ... ] }
//   { "type": "calibration",
//     "coefficients": [12 angka...], "intercept": number, "mape": number }
//
// Response (untuk type=samples):
//   { "ok": true, "calibration": CalibrationV2 | null }
//   CalibrationV2: { coefficients?, intercept?, mape, modelType, modelData? }
//   - Kalau manggaId ada & valid: kalibrasi mangga tsb (terbaru).
//   - Kalau tidak: kalibrasi global (mangga_id NULL, terbaru).
//
// Urutan 12 fitur HARUS: [R,S,T,U,V,W, colorR,colorG,colorB,colorC, temp, hum]

import { createAdminClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Token',
};

const NUM_FEATURES = 12;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// Validasi manggaId. Return null kalau manggaId kosong/0 -> global.
// Kalau mangga tidak ditemukan, return null (sample tetap masuk tanpa tag).
async function validateMangga(admin: any, manggaId: unknown): Promise<number | null> {
  if (manggaId === undefined || manggaId === null || manggaId === 0 || manggaId === '0') return null;
  const id = Number(manggaId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const { data, error } = await admin.database
    .from('mangga')
    .select('id')
    .eq('id', id)
    .maybeSingle();
  if (error || !data) return null;
  return id;
}

// Ambil kalibrasi terbaru: scoped per mangga kalau manggaId != null, selain itu global.
async function latestCalibration(admin: any, manggaId: number | null) {
  let query = admin.database
    .from('calibration')
    .select('coefficients, intercept, mape, model_type, model_data')
    .order('id', { ascending: false })
    .limit(1);
  if (manggaId) {
    query = query.eq('mangga_id', manggaId);
  } else {
    query = query.is('mangga_id', null);
  }
  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error('[ingest] calib read error:', error);
    return null;
  }
  if (!data) return null;
  return {
    coefficients: data.coefficients,
    intercept: data.intercept,
    mape: data.mape,
    modelType: data.model_type,
    modelData: data.model_data,
  };
}

export default async function handler(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return json({ ok: false, error: 'method not allowed' }, 405);
  }

  // ---- Auth device token ----
  const deviceToken = req.headers.get('X-Device-Token') ?? '';
  const expectedToken = Deno.env.get('NUTRISENSE_DEVICE_TOKEN') ?? '';
  if (!expectedToken || deviceToken !== expectedToken) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  // ---- Parse body ----
  let payload: any;
  try {
    payload = await req.json();
  } catch {
    return json({ ok: false, error: 'invalid json' }, 400);
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  try {
    if (payload.type === 'samples') {
      if (!Array.isArray(payload.samples)) {
        return json({ ok: false, error: 'samples must be an array' }, 400);
      }

      // Polling kosong dari device tetap valid: tidak ada sampel, hanya minta
      // kalibrasi terbaru. Jangan dianggap error supaya log tidak penuh 400.
      if (payload.samples.length === 0) {
        const calib = await latestCalibration(admin, null);
        return json({ ok: true, calibration: calib });
      }

      console.error('[ingest] INCOMING PAYLOAD:', JSON.stringify(payload).slice(0, 800));

      // Validasi manggaId (pakai yang ada di item pertama; semua item dianggap satu session)
      const manggaId = await validateMangga(admin, payload.samples[0]?.manggaId);

      // Build rows. Tiap item: { f: [12], ts?, manggaId?, ingestKey? }
      const rows = payload.samples.map((s: any) => {
        const f = s.f;
        if (!Array.isArray(f) || f.length !== NUM_FEATURES) {
          throw new Error('sample.f harus array 12 angka');
        }
        const row: Record<string, unknown> = {
          nir_r: f[0], nir_s: f[1], nir_t: f[2],
          nir_u: f[3], nir_v: f[4], nir_w: f[5],
          color_r: f[6], color_g: f[7], color_b: f[8], color_c: f[9],
          temperature: f[10], humidity: f[11],
        };
        if (manggaId) row.mangga_id = manggaId;

        const ingestKey = typeof s.ingestKey === 'string' && s.ingestKey.length > 0 ? s.ingestKey : null;
        if (ingestKey) row.ingest_key = ingestKey;

        // Timestamp relatif dari device (millis() sejak boot) tidak valid diubah
        // langsung jadi tanggal. Kalau angka < 1e12, anggap uptime dan pakai now.
        const ts = Number(s.ts);
        row.created_at = Number.isFinite(ts) && ts > 1e12
          ? new Date(ts).toISOString()
          : new Date().toISOString();
        return row;
      });

      // Dedupe pakai ingest_key supaya queue lama / command dobel tidak bikin
      // baris identik. Baris tanpa ingest_key tetap masuk (legacy).
      const newKeys = rows
        .map((r) => r.ingest_key as string | undefined)
        .filter((k): k is string => !!k);
      if (newKeys.length > 0) {
        const existingKeys = new Set<string>();
        for (let i = 0; i < newKeys.length; i += 50) {
          const chunk = newKeys.slice(i, i + 50);
          const { data: existing } = await admin.database
            .from('samples')
            .select('ingest_key')
            .in('ingest_key', chunk);
          for (const row of (existing ?? []) as { ingest_key: string | null }[]) {
            if (row.ingest_key) existingKeys.add(row.ingest_key);
          }
        }
        const seen = new Set<string>();
        for (let i = rows.length - 1; i >= 0; i--) {
          const key = rows[i].ingest_key as string | undefined;
          if (!key) continue;
          if (existingKeys.has(key) || seen.has(key)) {
            rows.splice(i, 1);
          } else {
            seen.add(key);
          }
        }
      }

      if (rows.length > 0) {
        const { error: insertError } = await admin.database
          .from('samples')
          .insert(rows);
        if (insertError) {
          console.error('[ingest] insert error:', insertError);
          return json({ ok: false, error: 'insert failed' }, 500);
        }
      }

      const calib = await latestCalibration(admin, manggaId);

      return json({ ok: true, calibration: calib });
    }

    if (payload.type === 'calibration') {
      const coef = payload.coefficients;
      if (!Array.isArray(coef) || coef.length !== NUM_FEATURES) {
        return json({ ok: false, error: 'coefficients harus array 12 angka' }, 400);
      }
      const intercept = Number(payload.intercept);
      const mape = Number(payload.mape);
      if (Number.isNaN(intercept) || Number.isNaN(mape)) {
        return json({ ok: false, error: 'intercept/mape invalid' }, 400);
      }

      const { error } = await admin.database
        .from('calibration')
        .insert([{ coefficients: coef, intercept, mape }]);
      if (error) {
        console.error('[ingest] calibration insert error:', error);
        return json({ ok: false, error: 'calibration insert failed' }, 500);
      }
      return json({ ok: true });
    }

    return json({ ok: false, error: 'unknown type' }, 400);
  } catch (e: any) {
    console.error('[ingest] error:', e?.message ?? e);
    return json({ ok: false, error: e?.message ?? 'internal error' }, 500);
  }
}
