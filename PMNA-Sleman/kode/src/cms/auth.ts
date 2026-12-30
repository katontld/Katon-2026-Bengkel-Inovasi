// Login CMS: sesi cookie bertanda tangan (HMAC-SHA256) + bypass yang aman secara bawaan.
import { CMS_BYPASS_IN_DEV } from '../config.js';

const COOKIE = 'pmna_cms';
const MAX_AGE = 60 * 60 * 8; // 8 jam
const env = (k: string) => (typeof process !== 'undefined' ? process.env[k] : undefined);
const enc = new TextEncoder();

/** Bypass aktif HANYA di npm run dev (selama CMS_BYPASS_IN_DEV = true), atau jika CMS_BYPASS_AUTH=1 diisi sengaja. */
export const bypassActive = () => (import.meta.env.DEV && CMS_BYPASS_IN_DEV && env('CMS_FORCE_LOGIN') !== '1') || env('CMS_BYPASS_AUTH') === '1';

/** Apakah login produksi sudah dikonfigurasi? */
export const authConfigured = () => !!(env('CMS_ADMIN_EMAIL') && env('CMS_ADMIN_PASSWORD') && (env('CMS_SESSION_SECRET') || '').length >= 24);

const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function hmacKey() {
  return crypto.subtle.importKey('raw', enc.encode(env('CMS_SESSION_SECRET') || 'dev-only-secret-not-used-in-prod'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function createSession(email: string): Promise<string> {
  const payload = b64(enc.encode(JSON.stringify({ e: email, x: Date.now() + MAX_AGE * 1000 })));
  const sig = b64(await crypto.subtle.sign('HMAC', await hmacKey(), enc.encode(payload)));
  return `${payload}.${sig}`;
}

export async function readSession(cookieHeader: string | null): Promise<{ email: string } | null> {
  if (!cookieHeader) return null;
  const m = cookieHeader.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!m) return null;
  const [payload, sig] = m.slice(COOKIE.length + 1).split('.');
  if (!payload || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(), unb64(sig), enc.encode(payload));
    if (!ok) return null;
    const d = JSON.parse(new TextDecoder().decode(unb64(payload)));
    if (!d.x || d.x < Date.now()) return null;
    return { email: d.e };
  } catch { return null; }
}

export const sessionCookie = (value: string, secure: boolean) =>
  `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
export const clearCookie = (secure: boolean) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`;

/** Perbandingan waktu-konstan lewat hash. */
async function safeEqual(a: string, b: string) {
  const [ha, hb] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const x = new Uint8Array(ha), y = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export async function checkCredentials(email: string, password: string): Promise<boolean> {
  if (!authConfigured()) return false;
  const okE = await safeEqual(email.trim().toLowerCase(), (env('CMS_ADMIN_EMAIL') as string).trim().toLowerCase());
  const okP = await safeEqual(password, env('CMS_ADMIN_PASSWORD') as string);
  return okE && okP;
}

export async function isAuthed(request: Request): Promise<boolean> {
  if (bypassActive()) return true;
  return !!(await readSession(request.headers.get('cookie')));
}
