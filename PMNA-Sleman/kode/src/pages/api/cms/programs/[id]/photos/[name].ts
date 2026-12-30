import type { APIRoute } from 'astro';
import { writeData, deletePhoto, logChange } from '../../../../../../cms/storage';
import { json, fail, findProgram } from '../../../../../../cms/http';

export const prerender = false;

export const DELETE: APIRoute = async ({ params }) => {
  const { data, index } = await findProgram(params.id!);
  if (index < 0) return fail('Program tidak ditemukan.', 404);
  const prog = data.programs[index];
  if (!prog.fotos.includes(params.name!)) return fail('Foto tidak ditemukan.', 404);
  prog.fotos = prog.fotos.filter((n) => n !== params.name);
  await writeData(data);
  await deletePhoto(prog.id, params.name!);
  await logChange(`Menghapus foto di program ${prog.judul.id}`);
  return json({ ok: true, fotos: prog.fotos });
};
