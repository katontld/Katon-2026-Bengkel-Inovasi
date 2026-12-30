// NutriSense Mango - Device state edge function
// GET: device polls for active mangga_id
// POST: web sets active mangga

import { createAdminClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

  const deviceToken = req.headers.get('X-Device-Token') ?? '';
  const expectedToken = Deno.env.get('NUTRISENSE_DEVICE_TOKEN') ?? '';
  if (!expectedToken || deviceToken !== expectedToken) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  if (req.method === 'GET') {
    // Device polls for active mangga
    const { data } = await admin.database
      .from('device_state')
      .select('active_mangga_id, active_mangga_name')
      .eq('id', 1)
      .maybeSingle();
    return json({
      ok: true,
      manggaId: data?.active_mangga_id ?? null,
      manggaName: data?.active_mangga_name ?? '',
    });
  }

  if (req.method === 'POST') {
    // Web sets active mangga
    const body = await req.json().catch(() => ({}));
    const { manggaId, manggaName } = body;
    const { error } = await admin.database
      .from('device_state')
      .update({
        active_mangga_id: manggaId ?? null,
        active_mangga_name: manggaName ?? '',
        updated_at: new Date().toISOString(),
      })
      .eq('id', 1);
    if (error) return json({ ok: false, error: error.message }, 500);
    return json({ ok: true });
  }

  return json({ ok: false, error: 'method not allowed' }, 405);
}
