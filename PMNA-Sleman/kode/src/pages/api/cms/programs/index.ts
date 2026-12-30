import type { APIRoute } from 'astro';
import { readData, writeData, logChange } from '../../../../cms/storage';
import { sanitizeProgram, ValidationError } from '../../../../cms/schema';
import { json, fail } from '../../../../cms/http';
import { placeInGroup } from '../../../../cms/order';

export const prerender = false;

export const GET: APIRoute = async () => {
  const data = await readData();
  return json({ programs: [...data.programs].sort((a, b) => a.order - b.order) });
};

export const POST: APIRoute = async ({ request }) => {
  let body: any;
  try { body = await request.json(); } catch { return fail('Permintaan tidak valid.'); }
  try {
    const data = await readData();
    const maxOrder = data.programs.reduce((m, p) => Math.max(m, p.order), 0);
    const p = sanitizeProgram(body, undefined, maxOrder + 1);
    if (data.programs.some((x) => x.id === p.id)) return fail('Alamat (slug) sudah dipakai program lain. Ubah judul atau slug.', 409, 'id');
    // Program baru masuk ke kelompok sayapnya (PM bergabung dengan PM, dst.), bukan di paling bawah.
    data.programs = placeInGroup(data.programs, p);
    await writeData(data);
    await logChange(`Program baru: ${p.judul.id}`);
    return json({ ok: true, program: p }, 201);
  } catch (e) {
    if (e instanceof ValidationError) return fail(e.message, 422, e.field);
    console.error(e);
    return fail('Gagal menyimpan.', 500);
  }
};
