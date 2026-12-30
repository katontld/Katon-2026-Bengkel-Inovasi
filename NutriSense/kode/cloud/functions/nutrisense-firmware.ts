// NutriSense Mango - Firmware release manifest untuk OTA.
// Admin dashboard meng-upload .bin ke bucket `firmware` lalu menyimpan
// metadata di `firmware_releases`. ESP32 polling endpoint ini dengan
// X-Device-Token; kalau versi lebih baru dari `currentVersion`, response
// berisi URL download signed yang bisa langsung di-flash.
//
// Request dari device:
//   POST { "currentVersion": "1.0.0" }
//   POST { "type": "success", "version": "1.0.1" }  -> hapus release + file
// Response:
//   { "ok": true, "update": null }  -> tidak ada update
//   { "ok": true, "update": { "version", "url", "size", "notes" } }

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
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return json({ ok: false, error: 'method not allowed' }, 405);

  const deviceToken = req.headers.get('X-Device-Token') ?? '';
  const expectedToken = Deno.env.get('NUTRISENSE_DEVICE_TOKEN') ?? '';
  if (!expectedToken || deviceToken !== expectedToken) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const userId = Deno.env.get('NUTRISENSE_USER_ID');
  if (!userId) return json({ ok: false, error: 'server misconfigured' }, 500);

  let payload: any;
  try {
    payload = await req.json();
  } catch {
    payload = {};
  }

  const currentVersion = String(payload.currentVersion ?? '');

  const admin = createAdminClient({
    baseUrl: Deno.env.get('INSFORGE_BASE_URL')!,
    apiKey: Deno.env.get('INSFORGE_API_KEY')!,
  });

  // Device melaporkan update sukses: hapus release dan file .bin supaya tidak
  // didownload ulang. Hanya aman untuk setup satu device.
  if (payload.type === 'success') {
    const successVersion = String(payload.version ?? '');
    if (!successVersion) return json({ ok: false, error: 'version missing' }, 400);

    const { data: release, error: relErr } = await admin.database
      .from('firmware_releases')
      .select('id, storage_key')
      .eq('user_id', userId)
      .eq('version', successVersion)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (relErr) return json({ ok: false, error: 'release lookup failed' }, 500);

    if (release) {
      const { error: delErr } = await admin.database
        .from('firmware_releases')
        .delete()
        .eq('id', release.id);
      if (delErr) return json({ ok: false, error: 'release delete failed' }, 500);

      const { error: fileErr } = await admin.storage
        .from('firmware')
        .remove(release.storage_key);
      if (fileErr) console.error('[firmware] file delete error:', fileErr);
    }

    return json({ ok: true, cleared: true });
  }

  const { data: rows, error: selErr } = await admin.database
    .from('firmware_releases')
    .select('id, version, notes, storage_key')
    .eq('user_id', userId)
    .order('id', { ascending: false })
    .limit(1);

  if (selErr) {
    console.error('[firmware] select error:', selErr);
    return json({ ok: false, error: 'select failed' }, 500);
  }

  const latest = rows?.[0];
  if (!latest) return json({ ok: true, update: null });
  if (currentVersion && String(latest.version) === currentVersion) {
    return json({ ok: true, update: null });
  }

  // Buat signed URL untuk bucket private firmware. Perhatikan: admin client
  // yang sama dipakai sebagai storage client melalui method tersedia.
  const { data: signed, error: signErr } = await admin.storage
    .from('firmware')
    .createSignedUrl(String(latest.storage_key), 7 * 24 * 60 * 60);
  if (signErr || !signed?.signedUrl) {
    console.error('[firmware] signed url error:', signErr);
    return json({ ok: false, error: 'signed url failed' }, 500);
  }

  return json({
    ok: true,
    update: {
      version: latest.version,
      url: signed.signedUrl,
      notes: latest.notes ?? '',
    },
  });
}
