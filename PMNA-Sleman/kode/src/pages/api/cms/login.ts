import type { APIRoute } from 'astro';
import { authConfigured, checkCredentials, createSession, sessionCookie, bypassActive } from '../../../cms/auth';
import { json, fail } from '../../../cms/http';

export const prerender = false;

export const POST: APIRoute = async ({ request, url }) => {
  if (bypassActive()) return json({ ok: true, bypass: true });
  if (!authConfigured()) return fail('Login belum dikonfigurasi di server. Isi CMS_ADMIN_EMAIL, CMS_ADMIN_PASSWORD, dan CMS_SESSION_SECRET.', 503);
  let body: any;
  try { body = await request.json(); } catch { return fail('Permintaan tidak valid.'); }
  const ok = await checkCredentials(String(body?.email ?? ''), String(body?.password ?? ''));
  if (!ok) {
    await new Promise((r) => setTimeout(r, 700)); // memperlambat tebakan password
    return fail('Email atau password salah.', 401);
  }
  const res = json({ ok: true });
  res.headers.append('Set-Cookie', sessionCookie(await createSession(String(body.email).trim().toLowerCase()), url.protocol === 'https:'));
  return res;
};
