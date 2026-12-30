// Dijalankan sebelum build di Vercel: menarik konten CMS (Supabase) ke file di src/
// supaya situs statis memakai isi terbaru. Di komputer lokal skrip ini tidak melakukan apa-apa.
import fs from 'node:fs/promises';
import path from 'node:path';

const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const remote = (!!process.env.VERCEL || !!process.env.NETLIFY || process.env.CMS_PULL === '1') && url && key;
if (!remote) { console.log('[pull-cms] lokal atau Supabase belum diatur: dilewati (memakai data bawaan repo)'); process.exit(0); }

const H = { apikey: key, Authorization: `Bearer ${key}` };
const kv = async (k) => {
  const r = await fetch(`${url}/rest/v1/cms_kv?key=eq.${encodeURIComponent(k)}&select=value`, { headers: H });
  if (!r.ok) throw new Error(`baca ${k}: ${r.status}`);
  const rows = await r.json();
  return rows.length ? rows[0].value : null;
};
const file = async (p) => {
  const r = await fetch(`${url}/storage/v1/object/cms-media/${p.split('/').map(encodeURIComponent).join('/')}`, { headers: H });
  return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
};
const exists = (f) => fs.access(f).then(() => true, () => false);

try {
  const data = await kv('programs');
  if (!data) { console.log('[pull-cms] belum ada data di Supabase: memakai data bawaan repo'); process.exit(0); }

  await fs.writeFile('src/data/cms/programs.json', JSON.stringify(data, null, 2) + '\n');
  let n = 0;
  for (const p of data.programs) {
    for (const name of p.fotos ?? []) {
      const dst = path.join('src/assets/galeri', p.id, name);
      if (await exists(dst)) continue;
      const buf = await file(`foto/${p.id}/${name}`);
      if (!buf) { console.warn('[pull-cms] foto hilang di Supabase:', p.id, name); continue; }
      await fs.mkdir(path.dirname(dst), { recursive: true });
      await fs.writeFile(dst, buf);
      n++;
    }
  }
  // pengaturan situs + gambar struktur kepengurusan
  const settings = await kv('settings');
  if (settings) {
    await fs.writeFile('src/data/cms/settings.json', JSON.stringify(settings, null, 2) + '\n');
    for (const nm of [settings.strukturPm, settings.strukturNa]) {
      if (!nm) continue;
      const dst = path.join('src/assets/galeri/struktur', nm);
      if (await exists(dst)) continue;
      const buf = await file(`foto/struktur/${nm}`);
      if (buf) { await fs.mkdir(path.dirname(dst), { recursive: true }); await fs.writeFile(dst, buf); n++; }
    }
  }
  // isi situs (kontak, teks, pelantikan, mitra, mesin pencari) + foto pelantikan
  const site = await kv('site');
  if (site) {
    await fs.writeFile('src/data/cms/site.json', JSON.stringify(site, null, 2) + '\n');
    const names = new Set();
    for (const o of ['pm', 'na']) {
      const org = site.pelantikan?.[o];
      if (org?.utama) names.add(org.utama);
      for (const it of org?.items ?? []) if (it.foto) names.add(it.foto);
    }
    for (const nm of names) {
      const dst = path.join('src/assets/galeri/pelantikan', nm);
      if (await exists(dst)) continue;
      const buf = await file(`foto/pelantikan/${nm}`);
      if (buf) { await fs.mkdir(path.dirname(dst), { recursive: true }); await fs.writeFile(dst, buf); n++; }
      else console.warn('[pull-cms] foto pelantikan hilang di Supabase:', nm);
    }
  }
  console.log(`[pull-cms] ${data.programs.length} program, ${n} foto baru ditarik`);
} catch (e) {
  console.warn('[pull-cms] gagal, memakai data bawaan repo:', e?.message ?? e);
}
