import type { APIRoute } from 'astro';
import { getPhoto, usesBlobs } from '../../../cms/storage';

export const prerender = false;

// Menampilkan foto program di panel admin (hanya untuk yang sudah login, diatur di middleware).
export const GET: APIRoute = async ({ params, redirect }) => {
  const [id, name] = String(params.path ?? '').split('/');
  const p = id && name ? await getPhoto(id, name) : null;
  if (p) return new Response(p.data, { headers: { 'Content-Type': p.type, 'Cache-Control': 'private, max-age=300' } });
  // di produksi, foto bawaan repo tersedia sebagai thumbnail statis
  if (usesBlobs() && id && name) return redirect(`/cms-media/${id}/${name}`);
  return new Response('Tidak ditemukan', { status: 404 });
};
