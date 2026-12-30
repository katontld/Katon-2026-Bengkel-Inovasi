// Klien Supabase tipis (tanpa SDK): hanya memakai REST + Storage lewat fetch.
//  - Data (program, pengaturan, meta) disimpan di tabel  cms_kv (key text primary key, value jsonb)
//  - Foto disimpan di bucket privat  cms-media  dengan path  foto/<id>/<nama>
// Kunci yang dipakai: SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY (hanya di server, JANGAN dipakai di kode browser).
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined);

export const BUCKET = 'cms-media';

export const supabaseConfigured = () => !!(env('SUPABASE_URL') && env('SUPABASE_SERVICE_ROLE_KEY'));

const base = () => (env('SUPABASE_URL') as string).replace(/\/+$/, '');
// Kunci lama (service_role) berbentuk JWT "eyJ..." dan dikirim juga sebagai Bearer.
// Kunci baru (sb_secret_...) bukan JWT: cukup lewat header apikey.
const headers = (extra: Record<string, string> = {}) => {
  const key = env('SUPABASE_SERVICE_ROLE_KEY') as string;
  return { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}), ...extra };
};

async function check(res: Response, what: string) {
  if (res.ok) return res;
  let detail = '';
  try { detail = (await res.text()).slice(0, 200); } catch { /* abaikan */ }
  throw new Error(`Supabase ${what} gagal (${res.status}) ${detail}`);
}

/** Baca satu nilai JSON dari cms_kv (null jika belum ada). */
export async function kvGet<T = unknown>(key: string): Promise<T | null> {
  const res = await check(await fetch(`${base()}/rest/v1/cms_kv?key=eq.${encodeURIComponent(key)}&select=value`, { headers: headers() }), `baca ${key}`);
  const rows = (await res.json()) as { value: T }[];
  return rows.length ? rows[0].value : null;
}

/** Simpan (atau timpa) satu nilai JSON di cms_kv. */
export async function kvSet(key: string, value: unknown): Promise<void> {
  await check(
    await fetch(`${base()}/rest/v1/cms_kv?on_conflict=key`, {
      method: 'POST',
      headers: headers({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
    }),
    `simpan ${key}`
  );
}

const objectUrl = (path: string) => `${base()}/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;

export async function fileUpload(path: string, data: Uint8Array, type: string): Promise<void> {
  await check(await fetch(objectUrl(path), { method: 'POST', headers: headers({ 'Content-Type': type, 'x-upsert': 'true' }), body: data as unknown as BodyInit }), `unggah ${path}`);
}

export async function fileDownload(path: string): Promise<{ data: Uint8Array; type: string } | null> {
  const res = await fetch(objectUrl(path), { headers: headers() });
  if (res.status === 404 || res.status === 400) return null;
  await check(res, `unduh ${path}`);
  return { data: new Uint8Array(await res.arrayBuffer()), type: res.headers.get('content-type') ?? 'application/octet-stream' };
}

export async function fileRemove(path: string): Promise<void> {
  const res = await fetch(objectUrl(path), { method: 'DELETE', headers: headers() });
  if (res.status === 404) return;
  await check(res, `hapus ${path}`);
}
