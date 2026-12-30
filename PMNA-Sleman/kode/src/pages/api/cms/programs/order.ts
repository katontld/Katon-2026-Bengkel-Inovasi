import type { APIRoute } from 'astro';
import { readData, writeData, logChange } from '../../../../cms/storage';
import { json, fail } from '../../../../cms/http';

export const prerender = false;

/** Simpan urutan program sekaligus: body { ids: [slug, slug, …] } (urutan baru, atas ke bawah). */
export const POST: APIRoute = async ({ request }) => {
  let body: any;
  try { body = await request.json(); } catch { return fail('Permintaan tidak valid.'); }
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== 'string')) return fail('Daftar urutan tidak valid.', 422);
  const data = await readData();
  const known = new Map(data.programs.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const ordered = (ids as string[]).filter((id) => known.has(id) && !seen.has(id) && seen.add(id));
  // program yang tidak ada di daftar (misal baru dibuat dari perangkat lain) tetap ikut, di akhir sesuai urutan lama
  const rest = [...data.programs].sort((a, b) => a.order - b.order).filter((p) => !seen.has(p.id)).map((p) => p.id);
  [...ordered, ...rest].forEach((id, i) => { known.get(id)!.order = i + 1; });
  await writeData(data);
  await logChange('Mengubah urutan program');
  return json({ ok: true });
};
