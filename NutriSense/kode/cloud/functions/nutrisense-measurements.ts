// NutriSense Mango - Measurements edge function
// Endpoint untuk ESP32 mengirim data pengukuran ke tabel nutrisense_measurements.
// Endpoint: POST /functions/nutrisense-measurements
//
// Body:
//   {
//     "device_id": "5443B2AE6284",
//     "mangga_id": 49,
//     "mangga_name": "5 - C",
//     "nir_r": 2920, "nir_s": 597, "nir_t": 997,
//     "nir_u": 613, "nir_v": 405, "nir_w": 222,
//     "color_r": 79, "color_g": 132, "color_b": 84, "color_c": 311,
//     "temperature": 24.8, "humidity": 68,
//     "vitc_lab": 21.12,  // optional, NULL untuk data real-time
//     "vitc_pred": 22.5   // optional, hasil prediksi dari ESP32
//   }
//
// Response:
//   { "ok": true, "id": 123 }

import { createAdminClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Token',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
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

  // ---- Validate required fields ----
  const {
    device_id,
    mangga_id,
    nir_r, nir_s, nir_t, nir_u, nir_v, nir_w,
    color_r, color_g, color_b, color_c,
    temperature, humidity,
    vitc_lab,
    vitc_pred,
  } = payload;

  if (!device_id || typeof device_id !== 'string') {
    return json({ ok: false, error: 'device_id required' }, 400);
  }

  // Validate NIR values
  const nirValues = [nir_r, nir_s, nir_t, nir_u, nir_v, nir_w];
  if (nirValues.some((v) => typeof v !== 'number' || Number.isNaN(v))) {
    return json({ ok: false, error: 'all nir values required (numbers)' }, 400);
  }

  // Validate color values
  const colorValues = [color_r, color_g, color_b, color_c];
  if (colorValues.some((v) => typeof v !== 'number' || Number.isNaN(v))) {
    return json({ ok: false, error: 'all color values required (numbers)' }, 400);
  }

  if (typeof temperature !== 'number' || typeof humidity !== 'number') {
    return json({ ok: false, error: 'temperature and humidity required' }, 400);
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  try {
    // Kalau tidak ada mangga_id, buat mangga baru otomatis
    let finalManggaId = mangga_id ?? null;
    if (!finalManggaId) {
      const { data: newMangga, error: mErr } = await admin.database
        .from('mangga')
        .insert([{ name: 'Baru' }])
        .select('id')
        .single();
      if (mErr) {
        console.error('[measurements] auto-create mangga error:', mErr);
      } else {
        finalManggaId = (newMangga as { id: number }).id;
      }
    }
    const finalName = finalManggaId ? `Mangga #${finalManggaId}` : 'Tanpa Nama';

    const { data, error } = await admin.database
      .from('nutrisense_measurements')
      .insert([{
        device_id,
        mangga_id: finalManggaId,
        mangga_name: finalName,
        measured_at: new Date().toISOString(),
        nir_r: Math.round(nir_r),
        nir_s: Math.round(nir_s),
        nir_t: Math.round(nir_t),
        nir_u: Math.round(nir_u),
        nir_v: Math.round(nir_v),
        nir_w: Math.round(nir_w),
        color_r: Math.round(color_r),
        color_g: Math.round(color_g),
        color_b: Math.round(color_b),
        color_c: Math.round(color_c),
        temperature,
        humidity,
        vitc_lab: vitc_lab ?? null,
        vitc_pred: vitc_pred ?? null,
      }])
      .select('id')
      .single();

    if (error) {
      console.error('[measurements] insert error:', error);
      return json({ ok: false, error: 'insert failed' }, 500);
    }

    console.log(`[measurements] New measurement #${data.id} from ${device_id}`);
    return json({ ok: true, id: data.id });
  } catch (e: any) {
    console.error('[measurements] error:', e?.message ?? e);
    return json({ ok: false, error: e?.message ?? 'internal error' }, 500);
  }
}
