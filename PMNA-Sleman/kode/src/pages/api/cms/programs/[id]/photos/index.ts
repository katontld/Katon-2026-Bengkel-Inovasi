import type { APIRoute } from 'astro';
import { writeData, putPhoto, logChange } from '../../../../../../cms/storage';
import { json, fail, findProgram } from '../../../../../../cms/http';
import { sniff, toWebp, newName } from '../../../../../../cms/images';

export const prerender = false;

const MAX_BYTES = 4 * 1024 * 1024; // batas permintaan fungsi serverless ±4,5 MB; foto sudah dikecilkan di browser
const MAX_PHOTOS = 40;

export const POST: APIRoute = async ({ params, request }) => {
  const { data, index } = await findProgram(params.id!);
  if (index < 0) return fail('Simpan program dulu sebelum mengunggah foto.', 404);
  const prog = data.programs[index];
  if (prog.fotos.length >= MAX_PHOTOS) return fail(`Maksimal ${MAX_PHOTOS} foto per program.`, 422);

  let form: FormData;
  try { form = await request.formData(); } catch { return fail('Berkas tidak terbaca.'); }
  const file = form.get('file');
  if (!(file instanceof File)) return fail('Tidak ada berkas.');
  if (file.size > MAX_BYTES) return fail('Foto terlalu besar (maks 4 MB).', 413);

  const buf = new Uint8Array(await file.arrayBuffer());
  // terima JPEG / PNG / WebP, lalu ubah otomatis ke WebP (dikecilkan, metadata dibuang)
  if (!sniff(buf)) return fail('Format gambar tidak didukung (pakai JPEG, PNG, atau WebP).', 415);
  let webp: Uint8Array;
  try { webp = await toWebp(buf, { maxSide: 2000, quality: 84 }); } catch { return fail('Gambar tidak bisa diproses.', 422); }

  const name = newName('webp');
  try { await putPhoto(prog.id, name, webp, 'image/webp'); } catch (e: any) { return fail(e?.message ?? 'Gagal menyimpan foto.', 503); }
  prog.fotos.push(name);
  await writeData(data);
  await logChange(`Menambah foto di program ${prog.judul.id}`);
  return json({ ok: true, name, fotos: prog.fotos }, 201);
};
