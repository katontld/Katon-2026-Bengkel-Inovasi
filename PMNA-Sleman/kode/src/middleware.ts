import { defineMiddleware } from 'astro:middleware';
import { isAuthed, bypassActive } from './cms/auth';

const PUBLIC_ADMIN = ['/admin/login', '/api/cms/login'];

export const onRequest = defineMiddleware(async (ctx, next) => {
  const { pathname } = ctx.url;
  const isAdmin = pathname.startsWith('/admin');
  const isApi = pathname.startsWith('/api/cms');
  if (!isAdmin && !isApi) return next();

  // Perlindungan CSRF dasar untuk permintaan yang mengubah data: asal (Origin) harus sama dengan host.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(ctx.request.method)) {
    const origin = ctx.request.headers.get('origin');
    // Di Vercel, ctx.url bisa berbeda dari host yang dilihat browser: terima juga header Host / X-Forwarded-Host.
    const hosts = new Set([ctx.url.host, ctx.request.headers.get('host'), ...(ctx.request.headers.get('x-forwarded-host') ?? '').split(',').map((h) => h.trim())].filter(Boolean));
    let originHost = '';
    try { originHost = new URL(origin ?? '').host; } catch { /* Origin kosong/tidak valid */ }
    if (origin && !hosts.has(originHost)) {
      return new Response(JSON.stringify({ error: 'Asal permintaan tidak diizinkan.' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
    }
  }

  if (!PUBLIC_ADMIN.includes(pathname) && !(await isAuthed(ctx.request))) {
    if (isApi) return new Response(JSON.stringify({ error: 'Belum login.' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
    return ctx.redirect('/admin/login');
  }

  const res = await next();
  res.headers.set('X-Robots-Tag', 'noindex, nofollow');
  res.headers.set('Cache-Control', 'no-store');
  if (bypassActive()) res.headers.set('X-CMS-Bypass', '1');
  return res;
});
