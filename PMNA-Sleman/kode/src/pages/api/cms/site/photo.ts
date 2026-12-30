import type { APIRoute } from 'astro';
import { putPhoto } from '../../../../cms/storage';
import { sniff, toWebp, newName } from '../../../../cms/images';
import { json, fail } from '../../../../cms/http';

export const prerender = false;

const MAX_BYTES = 4 * 1024 * 1024;

/** Unggah foto pelantikan (JPEG/PNG/WebP → WebP). Mengembalikan nama berkas untuk dimasukkan ke daftar pelantikan. */
export const POST: APIRoute = async ({ request }) => {
  let form: FormData;
  try { form = await request.formData(); } catch { return fail('Berkas tidak terbaca.'); }
  const file = form.get('file');
  if (!(file instanceof File)) return fail('Tidak ada berkas.');
  if (file.size > MAX_BYTES) return fail('Foto terlalu besar (maks 4 MB).', 413);
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!sniff(buf)) return fail('Format gambar tidak didukung (pakai JPEG, PNG, atau WebP).', 415);
  let webp: Uint8Array;
  try { webp = await toWebp(buf, { maxSide: 1800, quality: 84 }); } catch { return fail('Gambar tidak bisa diproses.', 422); }
  const name = `up-${newName('webp')}`;
  try { await putPhoto('pelantikan', name, webp, 'image/webp'); } catch (e: any) { return fail(e?.message ?? 'Gagal menyimpan foto.', 503); }
  return json({ ok: true, name }, 201);
};
