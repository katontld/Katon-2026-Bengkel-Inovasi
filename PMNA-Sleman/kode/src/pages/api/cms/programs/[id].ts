import type { APIRoute } from 'astro';
import { writeData, deleteProgramPhotos, logChange } from '../../../../cms/storage';
import { sanitizeProgram, ValidationError } from '../../../../cms/schema';
import { json, fail, findProgram } from '../../../../cms/http';
import { placeInGroup } from '../../../../cms/order';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const { data, index } = await findProgram(params.id!);
  return index < 0 ? fail('Program tidak ditemukan.', 404) : json({ program: data.programs[index] });
};

export const PUT: APIRoute = async ({ params, request }) => {
  let body: any;
  try { body = await request.json(); } catch { return fail('Permintaan tidak valid.'); }
  const { data, index } = await findProgram(params.id!);
  if (index < 0) return fail('Program tidak ditemukan.', 404);
  try {
    const existing = data.programs[index];
    const next = sanitizeProgram(body, existing);
    // urutan foto boleh diubah, tapi hanya dengan nama foto yang memang sudah ada
    if (Array.isArray(body?.fotos)) {
      const allowed = new Set(existing.fotos);
      next.fotos = body.fotos.filter((n: unknown): n is string => typeof n === 'string' && allowed.has(n));
    }
    if (typeof body?.order === 'number' && Number.isFinite(body.order)) next.order = body.order;
    const body_ = (x: any) => JSON.stringify({ ...x, fotos: undefined, order: undefined, published: undefined, sayap: undefined });
    const judul = next.judul.id;
    const notes: string[] = [];
    if (body_(existing) !== body_(next)) notes.push(`Mengubah isi program ${judul}`);
    if (existing.sayap !== next.sayap) notes.push(`Mengganti sayap program ${judul}`);
    if (existing.published !== next.published) notes.push(next.published ? `Menayangkan program ${judul}` : `Menyembunyikan program ${judul} (draf)`);
    if (existing.fotos.join() !== next.fotos.join() && existing.fotos.length === next.fotos.length) notes.push(`Mengubah urutan foto di program ${judul}`);
    data.programs[index] = next;
    // Ganti sayap → program pindah ke akhir kelompok sayap yang baru
    if (existing.sayap !== next.sayap) data.programs = placeInGroup(data.programs, next);
    await writeData(data);
    for (const n of notes) await logChange(n);
    return json({ ok: true, program: next });
  } catch (e) {
    if (e instanceof ValidationError) return fail(e.message, 422, e.field);
    console.error(e);
    return fail('Gagal menyimpan.', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const { data, index } = await findProgram(params.id!);
  if (index < 0) return fail('Program tidak ditemukan.', 404);
  const [removed] = data.programs.splice(index, 1);
  await writeData(data);
  await deleteProgramPhotos(removed.id, removed.fotos);
  await logChange(`Menghapus program ${removed.judul.id}`);
  return json({ ok: true });
};
