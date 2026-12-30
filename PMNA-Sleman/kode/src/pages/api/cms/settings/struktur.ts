import type { APIRoute } from 'astro';
import { readSettings, writeSettings, putPhoto, deletePhoto, logChange } from '../../../../cms/storage';
import { json, fail } from '../../../../cms/http';
import { sniff, toWebp, newName } from '../../../../cms/images';

export const prerender = false;

const MAX_BYTES = 5 * 1024 * 1024;

/** Mengganti bagan struktur kepengurusan PCPM atau PCNA (field `org` = pm | na). JPEG/PNG/WebP, otomatis diubah ke WebP. */
const DEFAULTS = ['pm.webp', 'na.webp', 'dummy.webp']; // bawaan repo, jangan dihapus
export const POST: APIRoute = async ({ request }) => {
  let form: FormData;
  try { form = await request.formData(); } catch { return fail('Berkas tidak terbaca.'); }
  const org = String(form.get('org') ?? '');
  if (org !== 'pm' && org !== 'na') return fail('Pilih PCPM atau PCNA.', 422);
  const file = form.get('file');
  if (!(file instanceof File)) return fail('Tidak ada berkas.');
  if (file.size > MAX_BYTES) return fail('Gambar terlalu besar (maks 5 MB).', 413);
  const buf = new Uint8Array(await file.arrayBuffer());
  if (!sniff(buf)) return fail('Format gambar tidak didukung (pakai JPEG, PNG, atau WebP).', 415);
  let webp: Uint8Array;
  try { webp = await toWebp(buf, { maxSide: 3200, quality: 88 }); } catch { return fail('Gambar tidak bisa diproses.', 422); }

  const settings = await readSettings();
  const name = `${org}-${newName('webp')}`;
  try { await putPhoto('struktur', name, webp, 'image/webp'); } catch (e: any) { return fail(e?.message ?? 'Gagal menyimpan gambar.', 503); }
  const field = org === 'pm' ? 'strukturPm' : 'strukturNa';
  const old = settings[field];
  try { await writeSettings({ ...settings, [field]: name }); } catch (e: any) { return fail(e?.message ?? 'Gagal menyimpan pengaturan.', 503); }
  if (old && !DEFAULTS.includes(old)) await deletePhoto('struktur', old);
  await logChange(`Mengganti bagan struktur ${org === 'pm' ? 'PCPM' : 'PCNA'}`);
  return json({ ok: true, name });
};
