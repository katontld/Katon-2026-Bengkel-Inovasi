// NutriSense Mango - Rename mangga edge function
// Endpoint untuk mengubah nama mangga di tabel nutrisense_measurements.
// Endpoint: POST /functions/nutrisense-rename
//
// Body:
//   {
//     "old_name": "Mangga 2026-09-02 10:00",
//     "new_name": "5 - C"
//   }
//
// Response:
//   { "ok": true, "updated": 5 }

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

  const { old_name, new_name } = payload;

  if (!old_name || typeof old_name !== 'string') {
    return json({ ok: false, error: 'old_name required' }, 400);
  }
  if (!new_name || typeof new_name !== 'string' || new_name.length === 0) {
    return json({ ok: false, error: 'new_name required' }, 400);
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  try {
    const { data, error } = await admin.database
      .from('nutrisense_measurements')
      .update({ mangga_name: new_name })
      .eq('mangga_name', old_name)
      .select('id');

    if (error) {
      console.error('[rename] update error:', error);
      return json({ ok: false, error: 'update failed' }, 500);
    }

    const updated = data?.length ?? 0;
    console.log(`[rename] Renamed "${old_name}" to "${new_name}": ${updated} rows`);
    return json({ ok: true, updated });
  } catch (e: any) {
    console.error('[rename] error:', e?.message ?? e);
    return json({ ok: false, error: e?.message ?? 'internal error' }, 500);
  }
}
