import type { APIRoute } from 'astro';
import { clearCookie } from '../../../cms/auth';

export const prerender = false;

export const POST: APIRoute = async ({ url }) => {
  const res = new Response(JSON.stringify({ ok: true }), { headers: { 'Content-Type': 'application/json' } });
  res.headers.append('Set-Cookie', clearCookie(url.protocol === 'https:'));
  return res;
};
