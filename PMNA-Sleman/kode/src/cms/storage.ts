// Penyimpanan konten CMS.
//  - Lokal (npm run dev): file di src/data/cms/*.json dan foto di src/assets/galeri/<id>/ (langsung tampil di situs).
//  - Produksi (Vercel): Supabase (tabel cms_kv untuk data, bucket cms-media untuk foto).
//    Skrip scripts/pull-cms.mjs menariknya ke file saat build, jadi situs tetap statis & cepat.
import fs from 'node:fs/promises';
import path from 'node:path';
import seed from '../data/cms/programs.json';
import type { CmsData, CmsMeta } from './schema';
import seedSettings from '../data/cms/settings.json';
import { withDefaults, type SiteData } from './site';
import { supabaseConfigured, kvGet, kvSet, fileUpload, fileDownload, fileRemove } from './supabase';

export interface CmsSettings { strukturPm: string; strukturNa: string }

export interface PhotoBlob { data: Uint8Array; type: string }

const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined);

/** 'fs' = file lokal, 'supabase' = penyimpanan produksi, 'none' = produksi tetapi belum dikonfigurasi (hanya baca). */
export type StorageMode = 'fs' | 'supabase' | 'none';
export const storageMode = (): StorageMode => {
  const force = env('CMS_STORAGE');
  if (force === 'fs') return 'fs';
  if (force === 'supabase') return 'supabase';
  if (import.meta.env.DEV) return 'fs';
  return supabaseConfigured() ? 'supabase' : 'none';
};
/** Benar bila konten tersimpan di server jarak jauh (bukan file lokal). */
export const usesRemote = () => storageMode() !== 'fs';
/** Nama lama, dipertahankan supaya berkas lain tidak perlu diubah. */
export const usesBlobs = usesRemote;

const NOT_READY = 'Penyimpanan CMS belum diatur di server (SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY). Lihat docs/CMS-SETUP.md.';
const needWrite = () => { if (storageMode() === 'none') throw new Error(NOT_READY); };

const root = () => process.cwd();
const jsonPath = () => path.join(root(), 'src/data/cms/programs.json');
const settingsPath = () => path.join(root(), 'src/data/cms/settings.json');
const metaPath = () => path.join(root(), 'src/data/cms/.meta.json');
const photoDir = (id: string) => path.join(root(), 'src/assets/galeri', id);
const safe = (s: string) => /^[a-z0-9][a-z0-9._-]*$/i.test(s) && !s.includes('..');
const mimeOf = (name: string) => (/\.webp$/i.test(name) ? 'image/webp' : /\.png$/i.test(name) ? 'image/png' : 'image/jpeg');

async function getKv<T>(key: string): Promise<T | null> {
  if (storageMode() === 'supabase') return kvGet<T>(key);
  return null;
}

export async function readData(): Promise<CmsData> {
  if (storageMode() === 'fs') return JSON.parse(await fs.readFile(jsonPath(), 'utf8'));
  return (await getKv<CmsData>('programs')) ?? (seed as unknown as CmsData);
}

export async function writeData(d: CmsData): Promise<void> {
  const sorted = { ...d, programs: [...d.programs].sort((a, b) => a.order - b.order) };
  if (storageMode() === 'fs') await fs.writeFile(jsonPath(), JSON.stringify(sorted, null, 2) + '\n');
  else { needWrite(); await kvSet('programs', sorted); }
  await writeMeta({ updatedAt: new Date().toISOString() });
}

export async function readSettings(): Promise<CmsSettings> {
  try {
    const stored = storageMode() === 'fs' ? JSON.parse(await fs.readFile(settingsPath(), 'utf8')) : await getKv<Partial<CmsSettings>>('settings');
    return { ...(seedSettings as CmsSettings), ...(stored ?? {}) };
  } catch { return seedSettings as CmsSettings; }
}
export async function writeSettings(s: CmsSettings): Promise<void> {
  if (storageMode() === 'fs') await fs.writeFile(settingsPath(), JSON.stringify(s, null, 2) + '\n');
  else { needWrite(); await kvSet('settings', s); }
  await writeMeta({ updatedAt: new Date().toISOString() });
}

const sitePath = () => path.join(root(), 'src/data/cms/site.json');
export async function readSite(): Promise<SiteData> {
  try {
    const stored = storageMode() === 'fs' ? JSON.parse(await fs.readFile(sitePath(), 'utf8')) : await getKv<Partial<SiteData>>('site');
    return withDefaults(stored);
  } catch { return withDefaults(null); }
}
export async function writeSite(d: SiteData): Promise<void> {
  if (storageMode() === 'fs') await fs.writeFile(sitePath(), JSON.stringify(d, null, 2) + '\n');
  else { needWrite(); await kvSet('site', d); }
  await writeMeta({ updatedAt: new Date().toISOString() });
}

export async function readMeta(): Promise<CmsMeta> {
  try {
    if (storageMode() === 'fs') return JSON.parse(await fs.readFile(metaPath(), 'utf8'));
    return (await getKv<CmsMeta>('meta')) ?? {};
  } catch { return {}; }
}
export async function writeMeta(patch: CmsMeta): Promise<void> {
  const next = { ...(await readMeta()), ...patch };
  if (storageMode() === 'fs') await fs.writeFile(metaPath(), JSON.stringify(next, null, 2) + '\n');
  else { needWrite(); await kvSet('meta', next); }
}

/** Catat satu perubahan yang belum tayang (ditampilkan di dashboard & riwayat tayang). Teks yang sama dicatat sekali. */
export async function logChange(text: string): Promise<void> {
  try {
    const pending = (await readMeta()).pending ?? [];
    if (pending.includes(text)) return;
    await writeMeta({ pending: [...pending, text].slice(-100) });
  } catch { /* catatan tidak boleh menggagalkan penyimpanan */ }
}

export async function putPhoto(id: string, name: string, data: Uint8Array, type = 'image/webp'): Promise<void> {
  if (!safe(id) || !safe(name)) throw new Error('Nama berkas tidak valid');
  if (storageMode() === 'fs') {
    await fs.mkdir(photoDir(id), { recursive: true });
    await fs.writeFile(path.join(photoDir(id), name), data);
  } else { needWrite(); await fileUpload(`foto/${id}/${name}`, data, type); }
}

export async function getPhoto(id: string, name: string): Promise<PhotoBlob | null> {
  if (!safe(id) || !safe(name)) return null;
  try {
    if (storageMode() === 'fs') return { data: new Uint8Array(await fs.readFile(path.join(photoDir(id), name))), type: mimeOf(name) };
    if (storageMode() === 'none') return null;
    const f = await fileDownload(`foto/${id}/${name}`);
    return f ? { data: f.data, type: mimeOf(name) } : null;
  } catch { return null; }
}

export async function deletePhoto(id: string, name: string): Promise<void> {
  if (!safe(id) || !safe(name)) return;
  try {
    if (storageMode() === 'fs') await fs.rm(path.join(photoDir(id), name), { force: true });
    else if (storageMode() === 'supabase') await fileRemove(`foto/${id}/${name}`);
  } catch { /* abaikan */ }
}

/** Hapus semua foto satu program (saat program dihapus). */
export async function deleteProgramPhotos(id: string, names: string[]): Promise<void> {
  for (const n of names) await deletePhoto(id, n);
}
