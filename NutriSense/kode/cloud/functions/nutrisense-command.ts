// NutriSense Mango - Command edge function
// Menghubungkan dashboard ↔ ESP32 lewat polling command.
//
// Endpoint: POST /functions/nutrisense-command
//
// 1) Queue (dari dashboard):
//    Body: { "type": "queue", "manggaId": <id>, "action": "ukur", "count": 5 }
//    → insert device_commands status=pending.
//
// 2) Poll (dari ESP32, pakai X-Device-Token):
//    Body: { "type": "poll" }
//    → ambil & CLAIM command pending tertua milik user device
//      (pending → claimed), return { action, count, manggaId }.
//      Tidak ada command → { action: null }.
//
// Command yang sudah claimed tapi tidak pernah dieksekusi akan di-re-queue
// setelah COMMAND_STALE_MS (di-claim ulang kalau device online lagi).

import { createAdminClient } from 'npm:@insforge/sdk';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Device-Token',
};

const COMMAND_STALE_MS = 5 * 60 * 1000; // 5 menit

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

  // ---------------- Queue (dashboard) ----------------
  if (payload.type === 'queue') {
    const manggaId = Number(payload.manggaId);
    if (!Number.isInteger(manggaId) || manggaId <= 0) {
      return json({ ok: false, error: 'manggaId tidak valid' }, 400);
    }

    // Validasi mangga ada
    const { data: m, error: mErr } = await admin.database
      .from('mangga')
      .select('id, name')
      .eq('id', manggaId)
      .maybeSingle();
    if (mErr) return json({ ok: false, error: 'gagal validasi mangga' }, 500);
    if (!m) return json({ ok: false, error: 'mangga tidak ditemukan' }, 400);

    const count = Math.min(Math.max(Number(payload.count) || 1, 1), 50);
    // Info wizard (step/total) dikirim dashboard supaya OLED bisa sinkron
    const step = Number(payload.step) || 1;
    const total = Number(payload.total) || count;
    const { data: inserted, error: insErr } = await admin.database
      .from('device_commands')
      .insert([{
        mangga_id: manggaId,
        action: 'ukur',
        count,
        step,
        total,
        mangga_name: m.name,
      }])
      .select('id')
      .single();
    if (insErr) {
      console.error('[command] queue insert error:', insErr);
      return json({ ok: false, error: 'queue insert failed' }, 500);
    }
    const cmdId = inserted?.id;
    return json({ ok: true, action: 'ukur', count, manggaId, step, total, id: cmdId });
  }

  // ---------------- Poll (ESP32, device token) ----------------
  if (payload.type === 'poll') {
    const deviceToken = req.headers.get('X-Device-Token') ?? '';
    const expectedToken = Deno.env.get('NUTRISENSE_DEVICE_TOKEN') ?? '';
    if (!expectedToken || deviceToken !== expectedToken) {
      return json({ ok: false, error: 'unauthorized' }, 401);
    }

    // Re-queue command claimed yang sudah basi (device mati / tidak pernah selesai)
    const staleSince = new Date(Date.now() - COMMAND_STALE_MS).toISOString();
    await admin.database
      .from('device_commands')
      .update({ status: 'pending', claimed_at: null })
      .eq('status', 'claimed')
      .lt('claimed_at', staleSince);

    // Ambil command pending tertua, lalu claim (update status) supaya tidak
    // diambil device lain / double eksekusi.
    const { data: pending, error: selErr } = await admin.database
      .from('device_commands')
      .select('id, action, count, mangga_id, step, total, mangga_name')
      .eq('status', 'pending')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (selErr) {
      console.error('[command] poll select error:', selErr);
      return json({ ok: false, error: 'poll select failed' }, 500);
    }

    if (!pending) {
      return json({ ok: true, action: null });
    }

    const { error: claimErr } = await admin.database
      .from('device_commands')
      .update({ status: 'claimed', claimed_at: new Date().toISOString() })
      .eq('id', pending.id)
      .eq('status', 'pending');  // guard: hanya claim kalau masih pending
    if (claimErr) {
      console.error('[command] poll claim error:', claimErr);
      return json({ ok: false, error: 'claim failed' }, 500);
    }

    return json({
      ok: true,
      id: pending.id,
      action: pending.action,
      count: pending.count,
      manggaId: pending.mangga_id,
      step: pending.step,
      total: pending.total,
      manggaName: pending.mangga_name,
    });
  }

  // ---------------- Result (ESP32 melaporkan hasil eksekusi) ----------------
  if (payload.type === 'result') {
    const deviceToken = req.headers.get('X-Device-Token') ?? '';
    const expectedToken = Deno.env.get('NUTRISENSE_DEVICE_TOKEN') ?? '';
    if (!expectedToken || deviceToken !== expectedToken) {
      return json({ ok: false, error: 'unauthorized' }, 401);
    }

    const id = Number(payload.id);
    const result = payload.result;  // 'success' | 'error_sensor'
    if (!Number.isInteger(id) || id <= 0 ||
        (result !== 'success' && result !== 'error_sensor')) {
      return json({ ok: false, error: 'id/result tidak valid' }, 400);
    }

    // Cek command ada
    const { data: cmd, error: getErr } = await admin.database
      .from('device_commands')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (getErr) return json({ ok: false, error: 'cek command gagal' }, 500);
    if (!cmd) return json({ ok: false, error: 'command tidak ditemukan' }, 404);

    const { error: updErr } = await admin.database
      .from('device_commands')
      .update({
        status: 'done',
        result,
        result_msg: payload.msg ?? null,
        attempts: Number(payload.attempts) || 1,
        finished_at: new Date().toISOString(),
      })
      .eq('id', id);
    if (updErr) {
      console.error('[command] result update error:', updErr);
      return json({ ok: false, error: 'update hasil gagal' }, 500);
    }
    return json({ ok: true });
  }

  return json({ ok: false, error: 'unknown type' }, 400);
}
