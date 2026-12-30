import type { APIRoute } from 'astro';
import { readSite, writeSite, logChange } from '../../../../cms/storage';
import { sanitizeSection, SECTIONS, SiteError, type Section } from '../../../../cms/site';
import { json, fail } from '../../../../cms/http';

export const prerender = false;

/** Menyimpan satu bagian isi situs (kontak, mesinPencari, teks, pelantikan, mitra). */
export const PUT: APIRoute = async ({ params, request }) => {
  const section = params.section as Section;
  if (!SECTIONS.includes(section)) return fail('Bagian tidak dikenal.', 404);
  let body: unknown;
  try { body = await request.json(); } catch { return fail('Permintaan tidak valid.'); }
  try {
    const site = await readSite();
    const next = { ...site, [section]: sanitizeSection(section, body) };
    await writeSite(next);
    const label: Record<string, string> = { kontak: 'Kontak', mesinPencari: 'Mesin pencari', teks: 'Teks halaman', pelantikan: 'Pelantikan', mitra: 'Mitra' };
    if (JSON.stringify(site[section]) !== JSON.stringify(next[section])) await logChange(`Mengubah pengaturan: ${label[section] ?? section}`);
    return json({ ok: true, [section]: next[section] });
  } catch (e: any) {
    if (e instanceof SiteError) return fail(e.message, 422);
    console.error(e);
    return fail(e?.message ?? 'Gagal menyimpan.', 500);
  }
};
