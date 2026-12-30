import type { APIRoute } from 'astro';
import { writeMeta, readMeta, usesBlobs } from '../../../cms/storage';
import { json, fail } from '../../../cms/http';

export const prerender = false;

export const GET: APIRoute = async () => {
  const meta = await readMeta();
  const dirty = !!meta.updatedAt && (!meta.publishedAt || meta.updatedAt > meta.publishedAt);
  return json({ ...meta, pending: meta.pending ?? [], history: meta.history ?? [], dirty, local: !usesBlobs(), canPublish: !usesBlobs() || !!hookUrl() });
};

const hookUrl = () => process.env.CMS_BUILD_HOOK_URL || process.env.VERCEL_DEPLOY_HOOK_URL;

/** Catat penayangan di riwayat (perubahan yang menunggu dipindah ke satu entri). */
const stamp = async (publishedAt: string) => {
  const meta = await readMeta();
  const changes = meta.pending?.length ? meta.pending : ['(tanpa catatan perubahan)'];
  await writeMeta({ publishedAt, pending: [], history: [{ t: publishedAt, changes }, ...(meta.history ?? [])].slice(0, 30) });
  return meta;
};

/** Menjalankan build ulang situs agar perubahan tayang. Di lokal tidak perlu: perubahan langsung tampil. */
export const POST: APIRoute = async () => {
  if (!usesBlobs()) {
    await stamp(new Date().toISOString());
    return json({ ok: true, local: true, message: 'Mode lokal: perubahan sudah langsung tampil di situs.' });
  }
  const hook = hookUrl();
  if (!hook) return fail('Deploy hook belum diatur di server (VERCEL_DEPLOY_HOOK_URL).', 503);
  // Catat waktu SEBELUM memicu build: panel membandingkannya dengan waktu build (public/build.json) untuk tahu kapan selesai.
  const publishedAt = new Date().toISOString();
  const before = await stamp(publishedAt);
  let ok = false;
  try { ok = (await fetch(hook, { method: 'POST' })).ok; } catch { /* dianggap gagal */ }
  if (!ok) { await writeMeta({ publishedAt: before.publishedAt, pending: before.pending ?? [], history: before.history ?? [] }); return fail('Gagal memicu build di Vercel.', 502); }
  return json({ ok: true, publishedAt, message: 'Build dimulai. Perubahan tayang dalam 1–3 menit.' });
};

/** Hapus riwayat tayang: ?t=<waktu entri> untuk satu entri, atau ?all=1 untuk semuanya. Catatan "menunggu tayang" tidak ikut dihapus. */
export const DELETE: APIRoute = async ({ url }) => {
  const meta = await readMeta();
  const history = meta.history ?? [];
  if (url.searchParams.get('all') === '1') { await writeMeta({ history: [] }); return json({ ok: true, history: [] }); }
  const t = url.searchParams.get('t');
  if (!t || !history.some((e) => e.t === t)) return fail('Entri riwayat tidak ditemukan.', 404);
  const next = history.filter((e) => e.t !== t);
  await writeMeta({ history: next });
  return json({ ok: true, history: next });
};
